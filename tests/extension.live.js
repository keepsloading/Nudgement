const { chromium } = require('@playwright/test');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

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
  } finally {
    if (context) await context.close();
    await fs.rm(userDataDir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
