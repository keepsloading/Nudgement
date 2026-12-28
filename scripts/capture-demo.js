// Capture the real popup with synthetic articles and a deterministic demo provider.
const { chromium } = require('@playwright/test');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const extension = path.resolve(__dirname, '../nudgement-extension');
const output = path.resolve(__dirname, '../docs/nudgement-demo.png');
const articles = [
  { url: 'https://cityledger.test/rail-plan', publisher: 'City Ledger', title: 'Council backs protected cycle lanes' },
  { url: 'https://cityledger.test/rail-budget', publisher: 'City Ledger', title: 'Budget funds safer cycling routes' },
  { url: 'https://morningpost.test/rail-schools', publisher: 'Morning Post', title: 'Schools welcome protected cycle routes' },
  { url: 'https://cityledger.test/rail-safety', publisher: 'City Ledger', title: 'Safety plan includes protected cycle lanes' },
  { url: 'https://cityledger.test/rail-vote', publisher: 'City Ledger', title: 'New cycle network wins council support' }
];
const support = 'The city should expand protected cycle lanes.';
const oppose = 'The city should not expand protected cycle lanes.';
function html(article) {
  const quote = article.opposes ? oppose : support;
  const paragraph = 'The proposal would connect neighborhoods with a continuous network of protected routes. Council members discussed construction costs, road safety and access to local shops. Residents shared their views at a public meeting before the budget vote.';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta property="og:type" content="article"><meta property="og:site_name" content="${article.publisher}">
    <title>${article.title}</title></head><body><main><article><h1>${article.title}</h1>
    <p>${quote} ${paragraph}</p><p>${paragraph}</p><p>${paragraph}</p></article></main></body></html>`;
}

(async () => {
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'nudgement-demo-'));
  let context;
  try {
    context = await chromium.launchPersistentContext(profile, {
      channel: 'chromium', headless: true,
      args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`]
    });
    let [worker] = context.serviceWorkers();
    if (!worker) worker = await context.waitForEvent('serviceworker');
    const extensionId = new URL(worker.url()).host;
    await worker.evaluate(() => {
      const original = globalThis.fetch;
      globalThis.fetch = async (url, options) => {
        if (String(url).endsWith('/api/perspectives')) {
          const input = JSON.parse(options.body);
          const opposes = input.title.includes('question');
          return new Response(JSON.stringify({
            status: 'ready', issue: 'The city should expand protected cycle lanes',
            search_query: 'city protected cycle lanes',
            current: { position: opposes ? 'opposes' : 'supports',
              evidence: opposes ? 'The city should not expand protected cycle lanes.' : 'The city should expand protected cycle lanes.' },
            alternatives: [], related_status: 'not_requested'
          }), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }
        return original(url, options);
      };
    });
    await context.route(/^https:\/\/(cityledger|morningpost)\.test\//, async route => {
      const article = articles.find(item => item.url === route.request().url());
      await route.fulfill({ status: article ? 200 : 404, contentType: 'text/html', body: article ? html(article) : 'Not found' });
    });
    await worker.evaluate(() => chrome.storage.local.set({ auto_track_articles: true }));
    const page = await context.newPage();
    for (const article of articles) {
      await page.goto(article.url);
      await page.bringToFront();
      const deadline = Date.now() + 20000;
      while (Date.now() < deadline) {
        const saved = await worker.evaluate(async url => {
          const { nudge_history: history = [] } = await chrome.storage.local.get('nudge_history');
          return history.some(item => item.url === url && item.perspective);
        }, article.url);
        if (saved) break;
        await page.waitForTimeout(500);
      }
      const saved = await worker.evaluate(async url => {
        const { nudge_history: history = [] } = await chrome.storage.local.get('nudge_history');
        return history.some(item => item.url === url && item.perspective);
      }, article.url);
      if (!saved) {
        console.error('Demo diagnostics', await page.title(), await page.evaluate(() => document.visibilityState),
          await worker.evaluate(async () => chrome.storage.local.get(null)));
        throw new Error('Demo article was not recorded: ' + article.url);
      }
    }
    const tabId = await worker.evaluate(async () => (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0].id);
    const popup = await context.newPage();
    await popup.addInitScript(({ tabId, url }) => {
      chrome.tabs.query = async () => [{ id: tabId, url }];
    }, { tabId, url: articles.at(-1).url });
    await popup.goto(`chrome-extension://${extensionId}/popup.html`);
    await popup.locator('#position').getByText('Supports').waitFor();
    await popup.locator('#pattern-list .pattern-group').waitFor();
    await fs.mkdir(path.dirname(output), { recursive: true });
    await popup.locator('body').screenshot({ path: output });
    console.log(output);
  } finally {
    if (context) await context.close();
    await fs.rm(profile, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
