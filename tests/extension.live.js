const { chromium } = require('@playwright/test');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');

const extensionPath = path.resolve(__dirname, '../nudgement-extension');
const article = {
  url: 'https://example.test/nudgement-live-smoke',
  title: 'City should build protected cycle lanes, opinion argues',
  language: 'en',
  article_text: [
    'The city should build protected cycle lanes on its busiest streets. The author says protected lanes would separate cyclists from moving traffic, reduce crashes, and give children and older residents safer routes. The piece recommends funding a continuous network in the next transport budget. It argues that the city already has enough evidence from pilot corridors to expand the program. It asks the council to approve construction and treats safer cycling access as a public priority. Supporters may point to the safety benefits; opponents could object to removing parking spaces or changing traffic flow. The article concludes that the city should build the lanes.'
  ].join(' ')
};

async function main() {
  const userDataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'nudgement-live-'));
  let context;
  let server;
  try {
    const health = await fetch('http://127.0.0.1:5000/health');
    if (!health.ok) throw new Error('Local backend is not healthy.');

    context = await chromium.launchPersistentContext(userDataDir, {
      channel: 'chromium',
      headless: true,
      args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`]
    });
    let [serviceWorker] = context.serviceWorkers();
    if (!serviceWorker) serviceWorker = await context.waitForEvent('serviceworker');
    const extensionId = new URL(serviceWorker.url()).host;
    const page = await context.newPage();
    await page.goto(`chrome-extension://${extensionId}/popup.html`);

    const response = await page.evaluate((payload) => new Promise((resolve, reject) => {
      chrome.runtime.sendMessage({ action: 'analyze_perspectives', article: payload }, (result) => {
        if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
        else resolve(result);
      });
    }), article);

    if (!response?.result || response.result.status !== 'ready') {
      throw new Error(`Live analysis did not return a ready result (${response?.reason || response?.unavailable || 'invalid response'}).`);
    }
    console.log(JSON.stringify({
      status: response.result.status,
      position: response.result.current?.position,
      relatedStatus: response.result.related_status,
      alternatives: response.result.alternatives?.length ?? 0
    }));

    const paragraph = 'The city should build protected cycle lanes. The council should approve funding for the network in the next budget. Protected lanes would separate cyclists from traffic and connect neighborhoods with safer routes. The proposal would also improve access to schools and shops. ';
    const html = `<!doctype html><html lang="en"><head><meta property="og:type" content="article">
      <title>City should build protected cycle lanes</title></head><body><article>
      <h1>City should build protected cycle lanes</h1><p>${paragraph.repeat(4)}</p></article></body></html>`;
    server = http.createServer((_request, result) => {
      result.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      result.end(html);
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const fixtureUrl = `http://127.0.0.1:${server.address().port}/news/cycle-lanes`;
    const articlePage = await context.newPage();
    await articlePage.goto(fixtureUrl);
    const tabId = await serviceWorker.evaluate(async () => (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0].id);
    const popup = await context.newPage();
    await popup.addInitScript(({ tabId, fixtureUrl }) => {
      chrome.tabs.query = async () => [{ id: tabId, url: fixtureUrl }];
    }, { tabId, fixtureUrl });
    await popup.goto(`chrome-extension://${extensionId}/popup.html`);
    await popup.locator('#position').getByText('Supports').waitFor({ timeout: 65000 });
    await popup.locator('#overview').waitFor({ timeout: 10000 });
    console.log('Live article extraction, popup analysis and local history passed.');
  } finally {
    if (context) await context.close();
    if (server) await new Promise(resolve => server.close(resolve));
    await fs.rm(userDataDir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
