const { test, expect, chromium } = require('@playwright/test');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const extensionPath = path.resolve(__dirname, '../nudgement-extension');
const fixturePath = path.resolve(__dirname, 'fixture.html');
let server;
let fixtureUrl;

test.beforeAll(async () => {
  const fixtureHtml = fs.readFileSync(fixturePath, 'utf8');
  const germanFixtureHtml = fixtureHtml
    .replace('<html lang="en">', '<html lang="de">')
    .replaceAll('Warning: shocking health crisis experts say you should not ignore', 'Energiepolitik in Deutschland: Debatte über Kernkraft')
    .replaceAll('Doctors warn that a dangerous disease may be spreading, and symptoms could appear before people realize they need treatment.', 'Die Energiewende in Deutschland wird oft mit dem Ausstieg aus der Kernenergie verbunden.')
    .replaceAll('Health experts say the risk is serious. A new report describes a possible crisis and urges readers to learn what medical researchers know.', 'Einige Stimmen fordern den Weiterbetrieb bestehender Kraftwerke, andere wollen stärker in erneuerbare Energien investieren.')
    .replaceAll('The article discusses vaccines, prevention, public health, and the evidence doctors are reviewing. It recommends checking reliable medical sources.', 'Der Bericht beschreibt verschiedene Argumente, ohne eine eigene Empfehlung abzugeben.');
  const challengeFixtureHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta property="og:type" content="article">
    <title>Sorry, you have been blocked</title></head><body><main><article>
    <h1>Sorry, you have been blocked</h1>
    <p>Your request has been blocked by the security service. Automated requests are not allowed.</p>
    <p>Contact the site administrator if you think this is an error.</p>
    </article></main></body></html>`;
  const clientChallengeFixtureHtml = '<!doctype html><html lang="en"><head><title>Client Challenge</title></head><body></body></html>';
  const momentChallengeFixtureHtml = '<!doctype html><html lang="en"><head><title>Just a moment...</title></head><body></body></html>';
  const bodyChallengeFixtureHtml = `<!doctype html><html lang="en"><head><meta property="og:type" content="article">
    <title>News article</title></head><body><main><article><h1>News article</h1>
    <p>This request was flagged for automated requests. Access denied by the security service.</p>
    <p>Contact the site administrator if you think this is an error.</p>
    </article></main></body></html>`;
  const legitimateSecurityCopy = Array.from({ length: 14 }, (_, index) =>
    `<p>Example ${index + 1}: researchers describe unusual traffic, automated requests, and access denied screens while explaining how news sites protect their publishing systems. The article reports these examples as part of a wider investigation into web infrastructure and reader access.</p>`
  ).join('');
  const legitimateSecurityArticleHtml = `<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta property="og:type" content="article"><title>Why some news pages block automated traffic</title></head>
    <body><main><article><h1>Why some news pages block automated traffic</h1>${legitimateSecurityCopy}</article></main></body></html>`;
  server = http.createServer((request, response) => {
    const requestUrl = new URL(request.url, 'http://127.0.0.1');
    if (!['/fixture', '/blocked', '/client-challenge', '/moment-challenge', '/body-challenge', '/legitimate-security-article'].includes(requestUrl.pathname)) {
      response.writeHead(404).end('Not found');
      return;
    }
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    if (requestUrl.pathname === '/blocked') response.end(challengeFixtureHtml);
    else if (requestUrl.pathname === '/client-challenge') response.end(clientChallengeFixtureHtml);
    else if (requestUrl.pathname === '/moment-challenge') response.end(momentChallengeFixtureHtml);
    else if (requestUrl.pathname === '/body-challenge') response.end(bodyChallengeFixtureHtml);
    else if (requestUrl.pathname === '/legitimate-security-article') response.end(legitimateSecurityArticleHtml);
    else if (requestUrl.searchParams.has('long')) response.end(fixtureHtml.replace('</article>',
      '<p>' + 'The city should expand the rail network because the proposed service would connect more neighborhoods. '.repeat(12) + '</p></article>'));
    else response.end(requestUrl.searchParams.get('lang') === 'de' ? germanFixtureHtml : fixtureHtml);
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  fixtureUrl = `http://127.0.0.1:${server.address().port}/fixture`;
});

test.afterAll(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
});

test('loads the extension without capturing pages until the reader opens it', async () => {
  const userDataDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'nudgement-chromium-'));
  let context;

  try {
    context = await chromium.launchPersistentContext(userDataDir, {
      channel: 'chromium',
      headless: true,
      args: [
        `--disable-extensions-except=${extensionPath}`,
        `--load-extension=${extensionPath}`
      ]
    });

    let [serviceWorker] = context.serviceWorkers();
    if (!serviceWorker) serviceWorker = await context.waitForEvent('serviceworker');

    const extensionId = new URL(serviceWorker.url()).host;
    expect(extensionId).toBeTruthy();

    const page = await context.newPage();
    const secondPage = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    secondPage.on('pageerror', (error) => pageErrors.push(error.message));
    await Promise.all([
      page.goto(fixtureUrl),
      secondPage.goto(`${fixtureUrl}?lang=de`)
    ]);
    await expect(page.locator('h1')).toHaveText('Warning: shocking health crisis experts say you should not ignore');

    const unpromptedHistory = await serviceWorker.evaluate(async () => {
      const { nudge_history: history = [] } = await chrome.storage.local.get('nudge_history');
      return history;
    });
    expect(unpromptedHistory).toEqual([]);

    const blockedPage = await context.newPage();
    const blockedUrl = fixtureUrl.replace('/fixture', '/blocked');
    const clientChallengeUrl = fixtureUrl.replace('/fixture', '/client-challenge');
    const momentChallengeUrl = fixtureUrl.replace('/fixture', '/moment-challenge');
    const bodyChallengeUrl = fixtureUrl.replace('/fixture', '/body-challenge');
    const legitimateSecurityArticleUrl = fixtureUrl.replace('/fixture', '/legitimate-security-article');
    const clientChallengePage = await context.newPage();
    const momentChallengePage = await context.newPage();
    const bodyChallengePage = await context.newPage();
    const legitimateSecurityArticlePage = await context.newPage();
    await Promise.all([
      blockedPage.goto(blockedUrl),
      clientChallengePage.goto(clientChallengeUrl),
      momentChallengePage.goto(momentChallengeUrl),
      bodyChallengePage.goto(bodyChallengeUrl),
      legitimateSecurityArticlePage.goto(legitimateSecurityArticleUrl)
    ]);
    await expect(blockedPage.locator('h1')).toHaveText('Sorry, you have been blocked');
    await expect(momentChallengePage).toHaveTitle('Just a moment...');
    await blockedPage.waitForTimeout(3_000);
    const historyAfterBrowsing = await serviceWorker.evaluate(async () => {
      const { nudge_history: history = [] } = await chrome.storage.local.get('nudge_history');
      return history;
    });
    expect(historyAfterBrowsing).toEqual([]);
    expect(pageErrors).toEqual([]);

    const popupPage = await context.newPage();
    await popupPage.addInitScript(() => {
      const article = {
        title: 'A rail policy article',
        publisher: 'Example News',
        url: 'https://news.example/rail',
        language: 'en',
        article_text: 'The full article text is long enough for a position request to be sent to the local analysis service.'
      };
      window.__perspectiveRequests = 0;
      try { chrome.tabs.query = async () => [{ id: 11, url: article.url }]; } catch {}
      try { chrome.tabs.sendMessage = (_tabId, _message, callback) => callback({ article }); } catch {}
      try {
        chrome.runtime.sendMessage = (message, callback) => {
          if (message.action === 'analyze_perspectives') {
            window.__perspectiveRequests += 1;
            callback({ unavailable: true, reason: 'provider_not_configured' });
          } else if (message.action === 'get_history') callback({ history: [] });
          else callback({ ok: true });
        };
      } catch {}
    });
    await popupPage.goto(`chrome-extension://${extensionId}/popup.html`);
    await expect(popupPage.locator('.brand')).toContainText('Nudgement');
    await expect(popupPage.locator('#article-count')).toHaveText('0');
    await expect(popupPage.locator('#overview')).toBeHidden();
    await expect(popupPage.locator('#source-count')).toBeHidden();
    await expect(popupPage.locator('#analysis-state')).toContainText('Position analysis is not set up yet.');
    await popupPage.locator('#reload-btn').click();
    await expect.poll(() => popupPage.evaluate(() => window.__perspectiveRequests)).toBe(2);
    await expect(popupPage.locator('#analysis-state')).toContainText('Position analysis is not set up yet.');

    const historyPage = await context.newPage();
    await historyPage.goto(`chrome-extension://${extensionId}/popup.html`);
    await historyPage.evaluate(async () => {
      for (const [index, domain] of ['a.example', 'b.example', 'a.example'].entries()) {
        const url = `https://${domain}/rail-${index}`;
        await chrome.runtime.sendMessage({
          action: 'analyze', surface: 'article', url, host: domain,
          headline: `Rail article ${index}`, snippet: 'The city should expand rail.'
        });
        await chrome.runtime.sendMessage({
          action: 'save_perspective', url,
          perspective: {
            issue: 'The city should expand rail', position: index === 1 ? 'opposes' : 'supports',
            evidence: 'The city should expand rail.'
          }
        });
      }
    });
    await historyPage.reload();
    await expect(historyPage.locator('#patterns')).toBeVisible();
    await expect(historyPage.locator('#pattern-list')).toContainText('2 support · 1 oppose');
    const contrasting = await historyPage.evaluate(() => chrome.runtime.sendMessage({
      action: 'find_related', issue: 'The city should expand rail', position: 'supports',
      query: 'city rail', url: 'https://a.example/rail-0'
    }));
    expect(contrasting.related.source).toBe('history');
    expect(contrasting.related.alternatives).toHaveLength(1);
    expect(contrasting.related.alternatives[0].position).toBe('opposes');
  } finally {
    if (context) await context.close();
    await fs.promises.rm(userDataDir, { recursive: true, force: true });
  }
});

test('records visible articles only after opt-in and saves a position locally', async () => {
  const profile = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'nudgement-tracking-'));
  let context;
  try {
    context = await chromium.launchPersistentContext(profile, {
      channel: 'chromium', headless: true,
      args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`]
    });
    let [worker] = context.serviceWorkers();
    if (!worker) worker = await context.waitForEvent('serviceworker');
    const id = new URL(worker.url()).host;
    await worker.evaluate(() => {
      const original = globalThis.fetch;
      globalThis.fetch = async (url, options) => {
        if (String(url).endsWith('/api/perspectives')) {
          return new Response(JSON.stringify({
            status: 'ready', issue: 'The city should expand rail', search_query: 'city rail',
            current: { position: 'supports', evidence: 'The city should expand the rail network' },
            alternatives: [], related_status: 'not_requested'
          }), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }
        return original(url, options);
      };
    });
    await context.route('http://news.example/article', route => route.fulfill({
      contentType: 'text/html',
      body: fs.readFileSync(fixturePath, 'utf8').replace('</article>', '<p>' + 'A local article about city rail policy. '.repeat(20) + '</p></article>')
    }));
    const httpPage = await context.newPage();
    await httpPage.goto('http://news.example/article');
    const extracted = await worker.evaluate(async () => {
      const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      return chrome.tabs.sendMessage(tab.id, { action: 'get_current_article' });
    });
    expect(extracted.article.url).toBe('http://news.example/article');
    await httpPage.close();
    const page = await context.newPage();
    await page.goto(fixtureUrl + '?long=1&visit=before');
    await page.waitForTimeout(6200);
    expect(await worker.evaluate(async () => (await chrome.storage.local.get('nudge_history')).nudge_history || [])).toEqual([]);

    const settings = await context.newPage();
    await settings.goto(`chrome-extension://${id}/popup.html`);
    await settings.locator('.tracking summary').click();
    await settings.locator('#auto-track').check();
    await expect(settings.locator('#tracking-message')).toContainText('enabled');
    await settings.close();
    await page.bringToFront();
    await page.goto(fixtureUrl + '?long=1&visit=after');
    await expect.poll(async () => worker.evaluate(async () => {
      const { nudge_history: history = [] } = await chrome.storage.local.get('nudge_history');
      return history[0]?.perspective?.position;
    }), { timeout: 15000 }).toBe('supports');
    const history = await worker.evaluate(async () => (await chrome.storage.local.get('nudge_history')).nudge_history);
    expect(history).toHaveLength(1);
    expect(history[0].url).toContain('visit=after');
  } finally {
    if (context) await context.close();
    await fs.promises.rm(profile, { recursive: true, force: true });
  }
});
