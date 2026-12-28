const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const popupHtml = fs.readFileSync(path.join(__dirname, '../nudgement-extension/popup.html'), 'utf8')
  .replace(/<link rel="stylesheet"[^>]*>/, '')
  .replace(/<script src="popup.js"><\/script>/, '');
const popupScript = fs.readFileSync(path.join(__dirname, '../nudgement-extension/popup.js'), 'utf8');
const readingPatterns = require('../nudgement-extension/reading-patterns.js');

function openPopup({ analysis, article, history = [], related, messages = [] } = {}) {
  const dom = new JSDOM(popupHtml, { runScripts: 'outside-only', url: 'chrome-extension://test/popup.html' });
  const { window } = dom;
  window.NudgementReadingPatterns = readingPatterns;
  window.chrome = {
    runtime: {
      lastError: undefined,
      sendMessage(message, callback) {
        messages.push(message);
        const response = message.action === 'analyze_perspectives' ? analysis
          : message.action === 'find_related' ? related : { ok: true, history };
        queueMicrotask(() => callback(response));
      }
    },
    tabs: {
      query: async () => [{ id: 7, url: 'https://news.example/article' }],
      sendMessage(_tabId, _message, callback) { queueMicrotask(() => callback({ article })); }
    },
    scripting: { executeScript: async () => {} }
  };
  window.eval(popupScript);
  return new Promise((resolve) => {
    window.document.addEventListener('DOMContentLoaded', () => setTimeout(() => resolve(dom), 20), { once: true });
  });
}

test('renders a returned position and only safe related links as text', async () => {
  const article = {
    title: '<img src=x onerror=alert(1)>',
    publisher: 'Example News',
    url: 'https://news.example/article',
    article_text: 'A long enough extracted article body used for the requested position analysis.'
  };
  const analysis = { result: {
    status: 'ready',
    search_query: 'city rail expansion',
    issue: 'Should the city expand the rail network?',
    current: { position: 'opposes', evidence: 'The article argues that expansion should be delayed.' },
    alternatives: [
      { title: 'A different view', publisher: 'Other News', url: 'https://other.example/rail', position: 'supports', evidence: 'The report supports expansion.' },
      { title: 'Unsafe link', publisher: 'Other News', url: 'javascript:alert(1)', position: 'supports' }
    ]
  } };
  const dom = await openPopup({ analysis, article });
  const { document } = dom.window;
  assert.equal(document.querySelector('#article-title').textContent, article.title);
  assert.equal(document.querySelector('#article-title img'), null);
  assert.equal(document.querySelector('#position').textContent, 'Opposes');
  assert.equal(document.querySelector('#issue').textContent, analysis.result.issue);
  const links = [...document.querySelectorAll('#related-list a')];
  assert.equal(links.length, 1);
  assert.equal(links[0].href, 'https://other.example/rail');
  assert.equal(links[0].rel, 'noopener noreferrer');
  assert.match(document.querySelector('#current-evidence-text').textContent, /delayed/);
  dom.window.close();
});

test('shows local comparisons and requests external coverage only on demand', async () => {
  const messages = [];
  const history = ['a.example', 'b.example', 'a.example'].map((domain, i) => ({
    timestamp: Date.now(), surface: 'article', domain, url: `https://${domain}/${i}`,
    title: `Article ${i}`,
    perspective: { issue: 'The city should expand rail', position: i === 1 ? 'opposes' : 'supports', evidence: 'An exact quote.' }
  }));
  const dom = await openPopup({
    messages, history,
    article: { title: 'Rail', publisher: 'Example', url: 'https://news.example/rail' },
    analysis: { result: { issue: 'The city should expand rail', search_query: 'city rail expansion',
      current: { position: 'supports', evidence: 'An exact quote.' }, alternatives: [], related_status: 'not_requested' } },
    related: { related: { related_status: 'ready', alternatives: [] } }
  });
  const { document } = dom.window;
  assert.equal(document.querySelector('#patterns').hidden, false);
  assert.match(document.querySelector('#pattern-list').textContent, /2 support · 1 oppose/);
  assert.equal(messages.some(m => m.action === 'find_related'), false);
  document.querySelector('#find-related').click();
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(messages.filter(m => m.action === 'find_related').length, 1);
  assert.match(document.querySelector('#related-list').textContent, /No related coverage found/);
  dom.window.close();
});

test('shows provider setup state without inventing a position', async () => {
  const dom = await openPopup({
    article: { title: 'An article', publisher: 'Example News', url: 'https://news.example/article', article_text: 'A sufficiently long article body for the test.' },
    analysis: { unavailable: true, reason: 'provider_not_configured' }
  });
  const { document } = dom.window;
  assert.match(document.querySelector('#analysis-state').textContent, /not set up yet/);
  assert.equal(document.querySelector('#position').textContent, '');
  assert.equal(document.querySelector('#related-list').children.length, 0);
  dom.window.close();
});

test('hides the weekly overview when there are no inspected articles', async () => {
  const dom = await openPopup({
    article: { title: 'An article', publisher: 'Example News', url: 'https://news.example/article', article_text: 'A sufficiently long article body for the test.' },
    analysis: { unavailable: true, reason: 'provider_not_configured' }
  });
  assert.equal(dom.window.document.querySelector('#overview').hidden, true);
  dom.window.close();
});

test('shows the weekly overview after an article has been inspected', async () => {
  const dom = await openPopup({
    history: [{ timestamp: Date.now(), surface: 'article', domain: 'example.com' }],
    article: { title: 'An article', publisher: 'Example News', url: 'https://news.example/article', article_text: 'A sufficiently long article body for the test.' },
    analysis: { unavailable: true, reason: 'provider_not_configured' }
  });
  assert.equal(dom.window.document.querySelector('#overview').hidden, false);
  assert.equal(dom.window.document.querySelector('#article-count').textContent, '1');
  dom.window.close();
});

test('keeps the article result visible when related-coverage search is unavailable', async () => {
  const dom = await openPopup({
    article: { title: 'An article', publisher: 'Example News', url: 'https://news.example/article', article_text: 'A sufficiently long article body for the test.' },
    analysis: { result: {
      status: 'ready',
      search_query: 'city rail expansion',
      issue: 'Should the city expand the rail network?',
      current: { position: 'supports', evidence: 'The city should expand the rail network.' },
      alternatives: [],
      related_status: 'unavailable'
    } }
  });
  assert.equal(dom.window.document.querySelector('#position').textContent, 'Supports');
  assert.equal(dom.window.document.querySelector('#related-section').hidden, false);
  assert.match(dom.window.document.querySelector('#related-list').textContent, /unavailable right now/);
  dom.window.close();
});
