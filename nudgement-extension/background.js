importScripts('reading-patterns.js');

const HISTORY_KEY = 'nudge_history';
const HISTORY_MAX = 500;
const EXCERPT_MAX_CHARS = 9000;
const PERSPECTIVES_API = 'http://127.0.0.1:5000/api/perspectives';
const AUTO_TRACK_KEY = 'auto_track_articles';
let historyWriteQueue = Promise.resolve();
const pendingArticles = new Map();
let automaticQueue = Promise.resolve();
let trackingGeneration = 0;

function validArticleRequest(article) {
  if (!article || typeof article !== 'object') return false;
  try {
    const url = new URL(article.url);
    return ['http:', 'https:'].includes(url.protocol) &&
      typeof article.title === 'string' && article.title.trim().length > 0 &&
      typeof article.article_text === 'string' && article.article_text.trim().length >= 80 &&
      article.article_text.length <= EXCERPT_MAX_CHARS;
  } catch {
    return false;
  }
}

function cleanPerspectiveResult(data) {
  const positions = new Set(['supports', 'opposes', 'mixed', 'unclear']);
  if (data?.status !== 'ready' || !data.current || !positions.has(data.current.position)) return null;
  const safeUrl = (value) => {
    try {
      const url = new URL(value);
      return ['http:', 'https:'].includes(url.protocol) ? url.href : '';
    } catch { return ''; }
  };
  const alternatives = Array.isArray(data.alternatives) ? data.alternatives.slice(0, 8).map((item) => ({
    title: cleanText(item?.title).slice(0, 220),
    publisher: cleanText(item?.publisher).slice(0, 100),
    url: safeUrl(item?.url),
    position: positions.has(item?.position) ? item.position : 'unclear',
    evidence: cleanText(item?.evidence).slice(0, 500)
  })).filter((item) => item.title && item.url) : [];
  return {
    status: 'ready',
    issue: cleanText(data.issue).slice(0, 240),
    search_query: cleanText(data.search_query).slice(0, 200),
    related_status: ['ready', 'unavailable', 'not_applicable', 'not_requested'].includes(data.related_status) ? data.related_status : 'ready',
    current: {
      position: data.current.position,
      evidence: cleanText(data.current.evidence).slice(0, 500)
    },
    alternatives
  };
}

function cleanText(value) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
}

function articleUrl(value) {
  try {
    const url = new URL(value);
    url.hash = '';
    for (const key of [...url.searchParams.keys()]) {
      if (/^(utm_|fbclid|gclid|ref$)/i.test(key)) url.searchParams.delete(key);
    }
    return url.href;
  } catch {
    return value || '';
  }
}

function recordArticle(message) {
  const entry = {
    timestamp: Date.now(),
    url: articleUrl(message.url),
    domain: cleanText(message.host).replace(/^www\./, ''),
    surface: message.surface || 'page',
    title: cleanText(message.headline || message.page_title || message.host),
    publisher: cleanText(message.site_name || message.host),
    author: cleanText(message.byline),
    publishedAt: cleanText(message.published_time),
    language: cleanText(message.language),
    excerpt: cleanText(message.snippet || message.excerpt).slice(0, EXCERPT_MAX_CHARS),
    extractionMethod: cleanText(message.extraction_debug?.extraction_strategy_used)
  };

  const write = historyWriteQueue.then(async () => {
    const items = await new Promise((resolve, reject) => chrome.storage.local.get([HISTORY_KEY], (result) => {
      if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
      else resolve(result);
    }));
    const history = Array.isArray(items[HISTORY_KEY]) ? items[HISTORY_KEY] : [];
    const existingIndex = history.findIndex((item) => item.url && item.url === entry.url);
    if (existingIndex >= 0) {
      const [existing] = history.splice(existingIndex, 1);
      history.push({
        ...existing,
        ...entry,
        perspective: existing.excerpt === entry.excerpt ? existing.perspective : undefined,
        firstSeen: existing.firstSeen || existing.timestamp,
        visitCount: (existing.visitCount || 1) + 1
      });
    } else {
      entry.firstSeen = entry.timestamp;
      entry.visitCount = 1;
      history.push(entry);
    }
    await new Promise((resolve, reject) => chrome.storage.local.set({ [HISTORY_KEY]: history.slice(-HISTORY_MAX) }, () => {
      if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
      else resolve();
    }));
  });
  historyWriteQueue = write.catch((error) => console.error('Nudgement: failed to update local history:', error));
  return write;
}

function savePerspective(url, p) {
  const write = historyWriteQueue.then(async () => {
    const items = await chrome.storage.local.get([HISTORY_KEY]);
    const history = Array.isArray(items[HISTORY_KEY]) ? items[HISTORY_KEY] : [];
    const entry = history.find(item => item.url === articleUrl(url) && item.surface === 'article');
    if (!entry) return false;
    entry.perspective = {
      issue: cleanText(p.issue).slice(0, 240),
      position: p.position,
      evidence: cleanText(p.evidence).slice(0, 500),
      search_query: cleanText(p.search_query).slice(0, 200)
    };
    await chrome.storage.local.set({ [HISTORY_KEY]: history });
    return true;
  });
  historyWriteQueue = write.catch(() => {});
  return write;
}

async function analyzePerspective(article) {
  if (!validArticleRequest(article)) return { unavailable: true, reason: 'invalid-article' };
  const key = articleUrl(article.url);
  const existing = pendingArticles.get(key);
  if (existing) return existing;
  const request = (async () => {
    const items = await chrome.storage.local.get([HISTORY_KEY]);
    const cached = (items[HISTORY_KEY] || []).find(item =>
      item.url === key && item.excerpt === cleanText(article.article_text) && item.perspective?.issue
    );
    if (cached) {
      const p = cached.perspective;
      const result = cleanPerspectiveResult({
        status: 'ready', issue: p.issue, search_query: p.search_query,
        current: p, related_status: 'not_requested', alternatives: []
      });
      if (result) return { result };
    }
    const knownIssues = [];
    const seenIssues = new Set();
    for (const entry of [...(items[HISTORY_KEY] || [])].reverse()) {
      const issue = cleanText(entry.perspective?.issue).slice(0, 240);
      const key = issue.toLowerCase();
      if (entry.url !== articleUrl(article.url) && issue && !seenIssues.has(key)) {
        seenIssues.add(key);
        knownIssues.push(issue);
        if (knownIssues.length === 12) break;
      }
    }
    try {
      const response = await fetch(PERSPECTIVES_API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          url: article.url, title: article.title,
          language: cleanText(article.language).slice(0, 35), article_text: article.article_text,
          known_issues: knownIssues
        }),
        signal: AbortSignal.timeout(60000), redirect: 'error'
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) return { unavailable: true, reason: data?.reason === 'provider_not_configured' ? 'provider_not_configured' : 'service_unavailable' };
      const result = cleanPerspectiveResult(data);
      return result ? { result } : { unavailable: true, reason: 'invalid_response' };
    } catch (error) {
      return { unavailable: true, reason: error?.name === 'TimeoutError' ? 'timeout' : 'service_unavailable' };
    }
  })();
  pendingArticles.set(key, request);
  try { return await request; } finally { pendingArticles.delete(key); }
}

async function trackArticleFromTab(tabId, expectedUrl, generation) {
  const settings = await chrome.storage.local.get([AUTO_TRACK_KEY]);
  if (settings[AUTO_TRACK_KEY] !== true || generation !== trackingGeneration) return;
  let response;
  try { response = await chrome.tabs.sendMessage(tabId, { action: 'get_current_article' }); } catch { return; }
  const article = response?.article;
  if (!validArticleRequest(article) || article.surface !== 'article' || !article.host ||
      articleUrl(article.url) !== articleUrl(expectedUrl) || generation !== trackingGeneration) return;
  await recordArticle({ ...article, headline: article.title, site_name: article.publisher, snippet: article.article_text });
  const task = automaticQueue.then(async () => {
    const current = await chrome.storage.local.get([AUTO_TRACK_KEY]);
    if (!current[AUTO_TRACK_KEY] || generation !== trackingGeneration) return;
    const analysis = await analyzePerspective(article);
    if (analysis.result && generation === trackingGeneration) {
      await savePerspective(article.url, {
        issue: analysis.result.issue, search_query: analysis.result.search_query, ...analysis.result.current
      });
    }
  });
  automaticQueue = task.catch(() => {});
  await task;
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.action === 'article_available') {
    if (!Number.isInteger(sender.tab?.id)) { sendResponse({ ok: false }); return false; }
    const task = trackArticleFromTab(sender.tab.id, sender.url, trackingGeneration);
    task.then(() => sendResponse({ ok: true }), () => sendResponse({ ok: false }));
    return true;
  }
  if (message?.action === 'get_tracking') {
    chrome.storage.local.get([AUTO_TRACK_KEY]).then(items => sendResponse({ enabled: items[AUTO_TRACK_KEY] === true }), () => sendResponse({ enabled: false }));
    return true;
  }
  if (message?.action === 'set_tracking') {
    if (message.enabled !== true) trackingGeneration++;
    chrome.storage.local.set({ [AUTO_TRACK_KEY]: message.enabled === true }).then(() => sendResponse({ ok: true }), () => sendResponse({ ok: false }));
    return true;
  }
  if (message?.action === 'analyze_perspectives') {
    analyzePerspective(message.article).then(sendResponse, () => sendResponse({ unavailable: true, reason: 'service_unavailable' }));
    return true;
  }

  if (message?.action === 'find_related') {
    const { issue, position, query, url } = message;
    if (typeof issue !== 'string' || !['supports', 'opposes'].includes(position) || typeof query !== 'string') {
      sendResponse({ unavailable: true });
      return false;
    }
    (async () => {
      const items = await chrome.storage.local.get([HISTORY_KEY]);
      const opposite = position === 'supports' ? 'opposes' : 'supports';
      const local = (items[HISTORY_KEY] || []).filter(entry =>
        entry.url !== articleUrl(url) && entry.perspective?.position === opposite &&
        entry.perspective.evidence &&
        NudgementReadingPatterns.issueKey(entry.perspective.issue) === NudgementReadingPatterns.issueKey(issue)
      ).map(entry => ({
        title: entry.title, publisher: entry.publisher || entry.domain, url: entry.url,
        position: opposite, evidence: entry.perspective.evidence
      }));
      if (local.length) {
        const cleaned = cleanPerspectiveResult({ status: 'ready', issue, current: { position },
          alternatives: local, related_status: 'ready' });
        return { related: { alternatives: cleaned.alternatives, related_status: 'ready', source: 'history' } };
      }
      if (!query.trim()) return { unavailable: true };
      const response = await fetch('http://127.0.0.1:5000/api/related', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ issue, position, query, url }),
        signal: AbortSignal.timeout(60000),
        redirect: 'error'
      });
      if (!response.ok) throw new Error('Related coverage unavailable');
      const data = await response.json();
      const cleaned = cleanPerspectiveResult({
        status: 'ready', issue, current: { position }, ...data
      });
      return cleaned ? { related: {
        alternatives: cleaned.alternatives, related_status: cleaned.related_status, source: 'search'
      } } : { unavailable: true };
    })().then(sendResponse, () => sendResponse({ unavailable: true }));
    return true;
  }

  if (message.action === 'analyze') {
    if (message.surface === 'article' && message.url && message.host && (message.headline || message.snippet)) {
      recordArticle(message).then(
        () => sendResponse({ ok: true }),
        () => sendResponse({ error: 'Could not save this article locally.' })
      );
      return true;
    }
    sendResponse({ ok: false, skipped: true });
    return false;
  }

  if (message.action === 'save_perspective') {
    const p = message.perspective;
    if (!p || typeof p.issue !== 'string' || !['supports', 'opposes', 'mixed', 'unclear'].includes(p.position)) {
      sendResponse({ ok: false });
      return false;
    }
    savePerspective(message.url, p).then(ok => sendResponse({ ok }), () => sendResponse({ ok: false }));
    return true;
  }

  if (message.action === 'get_history') {
    chrome.storage.local.get([HISTORY_KEY], (items) => {
      sendResponse({ history: items[HISTORY_KEY] || [] });
    });
    return true;
  }

  if (message.action === 'clear_history') {
    trackingGeneration++;
    const clear = historyWriteQueue.then(() => chrome.storage.local.remove([HISTORY_KEY]));
    historyWriteQueue = clear.catch(() => {});
    clear.then(() => sendResponse({ ok: true }), () => sendResponse({ ok: false }));
    return true;
  }
});
