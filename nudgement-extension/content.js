/**
 * Nudgement — content script
 * Extracts page metadata and a bounded article excerpt only when the popup
 * explicitly requests the current article.
 *
 * Preserved from original hackathon build (Boundier/IIT Bombay).
 * Changes: renamed globals, updated error strings, removed double declarations.
 */
const { cleanText, rankReadableCandidates, cleanBodyFallback, words, filterBoilerplate } = self.NudgementExtractor;

const MAX_SNIPPET_WORDS = 650;

function truncateWords(text, limit = MAX_SNIPPET_WORDS) {
  return words(text).slice(0, limit).join(' ');
}

function textFromSelectors(selectors, limit = 14000) {
  const seen = new Set();
  const chunks = [];
  selectors.forEach((selector) => {
    document.querySelectorAll(selector).forEach((node) => {
      if (!node || seen.has(node)) return;
      seen.add(node);
      const text = cleanText(node.innerText || node.textContent);
      if (text.length >= 24) chunks.push(text);
    });
  });
  return truncateWords(chunks.join(' '), limit);
}

function getMetaContent(selectors) {
  for (const selector of selectors) {
    const node = document.querySelector(selector);
    const content = cleanText(node?.getAttribute('content'));
    if (content) return content;
  }
  return '';
}

function getHeadline() {
  const metaTitle = getMetaContent([
    'meta[property="og:title"]',
    'meta[name="twitter:title"]'
  ]);
  const h1 = cleanText(document.querySelector('h1')?.textContent);
  const firstHeading = cleanText(
    Array.from(document.querySelectorAll('h1, h2'))
      .map((node) => cleanText(node.textContent))
      .find((text) => text.length >= 12) || ''
  );
  const bodyFallback = truncateWords(getVisibleBodyText(36), 18);
  const title = cleanText(document.title).replace(/\s+[|\-–—]\s+[^|\-–—]+$/, '');
  return cleanText(metaTitle || h1 || firstHeading || title || bodyFallback);
}

function getByline() {
  const author = getMetaContent([
    'meta[name="author"]',
    'meta[property="article:author"]',
    'meta[name="parsely-author"]'
  ]);
  return cleanText(author);
}

function getSiteName() {
  const siteName = getMetaContent([
    'meta[property="og:site_name"]',
    'meta[name="application-name"]'
  ]);
  return cleanText(siteName || location.hostname.replace(/^www\./, ''));
}

function getPageLanguage() {
  const raw = cleanText(
    document.documentElement.lang ||
    getMetaContent(['meta[property="og:locale"]', 'meta[name="language"]'])
  );
  if (!raw || /^auto$/i.test(raw)) return '';
  try {
    return Intl.getCanonicalLocales(raw.replace(/_/g, '-'))[0] || '';
  } catch {
    return raw.replace(/_/g, '-');
  }
}

function detectSurface() {
  const host = location.hostname.toLowerCase();
  const path = location.pathname.toLowerCase();
  const ogType = getMetaContent(['meta[property="og:type"]']).toLowerCase();

  if (host.includes('youtube.com') || host.includes('youtu.be')) return 'video';
  if (host.includes('reddit.com')) return 'social';
  if (host.includes('twitter.com') || host.includes('x.com')) return 'social';
  if (host.includes('facebook.com') || host.includes('instagram.com') || host.includes('threads.net')) return 'social';
  if (ogType === 'article' || document.querySelector('article')) return 'article';
  if (path.includes('/blog') || path.includes('/news') || path.includes('/story')) return 'article';
  return 'page';
}

function getArticleText() {
  return textFromSelectors([
    'article p', 'article li',
    '[itemprop="articleBody"] p',
    '[data-testid="article-body"] p',
    '.article-body p', '.story-body p', '.post-content p',
    'main p'
  ]);
}

function getSocialText() {
  return textFromSelectors([
    '[data-testid="tweetText"]',
    '[data-testid="post_message"]',
    '[slot="text-body"]',
    '[data-adclicklocation="title"]',
    '[data-click-id="text"]',
    '[data-testid="post-container"]',
    '[role="article"]',
    'shreddit-post',
    'main h1', 'main h2', 'main p'
  ], 450);
}

function getVideoText() {
  // Meta tags are the most reliable on dynamic video sites — always load before JS runs
  const metaDescription = getMetaContent([
    'meta[name="description"]',
    'meta[property="og:description"]',
    'meta[name="twitter:description"]'
  ]);
  // YouTube layout variants: yt-watch-metadata, expanded description, old layout
  const pageText = textFromSelectors([
    '#title h1',
    'ytd-expander #snippet-text',
    '#description yt-formatted-string',
    'ytd-expandable-video-description-body-renderer yt-formatted-string',
    'ytd-watch-metadata #description',
    '#description',
    'h1', 'main h1', 'main p'
  ], 320);
  return truncateWords([metaDescription, pageText].filter(Boolean).join(' '), 320);
}

function getGenericText() {
  const metaDescription = getMetaContent([
    'meta[name="description"]',
    'meta[property="og:description"]',
    'meta[name="twitter:description"]'
  ]);
  const pageText = textFromSelectors([
    'main h1', 'main h2', 'main p',
    'article', '[role="main"] p', 'body p'
  ], 500);
  return truncateWords([metaDescription, pageText].filter(Boolean).join(' '), 500);
}

function runReadabilityExtraction() {
  if (!self.Readability) return { attempted: false, success: false };
  try {
    const clone = document.cloneNode(true);
    const article = new self.Readability(clone, { charThreshold: 120, nbTopCandidates: 5 }).parse();
    const text = cleanText(article?.textContent || '');
    return { attempted: true, success: text.length >= 120, article, text };
  } catch (e) {
    return { attempted: true, success: false };
  }
}

function getVisibleBodyText(limit = 700) {
  if (!document.body) return '';
  const ignoredTags = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'SVG', 'CANVAS', 'IFRAME']);
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent || ignoredTags.has(parent.tagName)) return NodeFilter.FILTER_REJECT;
      const text = cleanText(node.textContent);
      if (text.length < 24) return NodeFilter.FILTER_REJECT;
      const style = window.getComputedStyle(parent);
      if (style.display === 'none' || style.visibility === 'hidden') return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    }
  });

  const chunks = [];
  const seen = new Set();
  while (walker.nextNode()) {
    const text = cleanText(walker.currentNode.textContent);
    if (text && !seen.has(text)) { seen.add(text); chunks.push(text); }
  }

  const treeWalkerText = truncateWords(chunks.join(' '), limit);
  if (treeWalkerText.length >= 40) return treeWalkerText;
  const bodyInnerText = truncateWords(cleanText(document.body.innerText || ''), limit);
  return bodyInnerText.length >= treeWalkerText.length ? bodyInnerText : treeWalkerText;
}

function isSupportedSurface(surface) {
  return ['article', 'video', 'social', 'page'].includes(surface);
}

function isUnsupportedPage() {
  const protocol = location.protocol.toLowerCase();
  if (protocol.startsWith('chrome') || protocol.startsWith('edge') || protocol.startsWith('about')) return true;
  const host = location.hostname.toLowerCase();
  return host.includes('chrome.google.com') || host.includes('microsoftedge.microsoft.com');
}

function isAccessChallengePage() {
  const title = cleanText(document.title).toLowerCase();
  if (/^(sorry, you have been blocked|client challenge|access denied|attention required|request blocked|security check|just a moment)(\b|$)/i.test(title)) {
    return true;
  }

  const bodyText = cleanText(document.body?.innerText || '').slice(0, 1800).toLowerCase();
  const strongChallengeMarkers = [
    /verify (that )?you are human/,
    /enable javascript and cookies to continue/,
    /you have been blocked/,
    /cloudflare ray id/,
    /your request (has been|was) blocked/,
    /security service.{0,80}(blocked|access)/
  ];
  if (strongChallengeMarkers.some((marker) => marker.test(bodyText))) return true;

  const secondaryMarkers = [/automated requests/, /unusual traffic/, /access denied/];
  return bodyText.length < 650 && secondaryMarkers.filter((marker) => marker.test(bodyText)).length >= 2;
}

function getFastSnippetLimit(surface) {
  if (surface === 'article') return 700;
  if (surface === 'video') return 220;
  if (surface === 'social') return 280;   // was 120 — Reddit/Threads posts can be long
  return 220;
}

function extractContent(full = false) {
  const surface = detectSurface();
  const headline = getHeadline();
  const byline   = getByline();
  let snippet  = '';
  let strategy = 'none';

  // Track fallback results lazily — only computed when needed
  let readabilityResult = null;
  let rankedResult      = null;

  // ── Strategy 1: surface-specific targeted selectors ──────────────────────
  if (surface === 'video')        snippet = getVideoText();
  else if (surface === 'social')  snippet = getSocialText();
  else if (surface === 'article') snippet = getArticleText();
  else                            snippet = getGenericText();

  const ENOUGH = 80; // minimum chars to consider a strategy successful
  if (snippet && snippet.length >= ENOUGH) {
    strategy = 'targeted-selectors';
  } else {
    // ── Strategy 2: Mozilla Readability (lazy) ────────────────────────────
    readabilityResult = runReadabilityExtraction();
    if (readabilityResult.success) {
      snippet  = truncateWords(readabilityResult.text, surface === 'article' ? 700 : 500);
      strategy = 'mozilla-readability';
    }

    // ── Strategy 3: Adaptive ranked DOM candidates (lazy) ─────────────────
    if (!snippet || snippet.length < ENOUGH) {
      rankedResult = rankReadableCandidates(document, { maxWords: surface === 'article' ? 700 : 500 });
      if (rankedResult.text.length >= ENOUGH) {
        snippet  = rankedResult.text;
        strategy = 'adaptive-ranked-candidates';
      }
    }

    // ── Strategy 4: Clean body fallback ───────────────────────────────────
    if (!snippet || snippet.length < ENOUGH) {
      snippet  = cleanBodyFallback(document, surface === 'article' ? 700 : 450);
      strategy = 'clean-body-fallback';
    }
  }

  // ── Post-processing: strip UI chrome / boilerplate lines ─────────────────
  if (snippet) snippet = filterBoilerplate(snippet) || snippet;

  if (!full) snippet = truncateWords(snippet, getFastSnippetLimit(surface));

  const finalByline   = cleanText(byline || readabilityResult?.article?.byline || '');
  const primaryText   = cleanText([headline, finalByline, snippet].filter(Boolean).join(' '));

  return {
    headline,
    byline:    finalByline,
    snippet,
    url:        location.href,
    host:       location.hostname,
    site_name:  cleanText(getSiteName() || readabilityResult?.article?.siteName || ''),
    language: getPageLanguage(),
    page_title: cleanText(document.title),
    surface,
    word_count:  words(primaryText).length,
    text_length: primaryText.length,
    excerpt: cleanText(
      getMetaContent(['meta[name="description"]', 'meta[property="og:description"]', 'meta[name="twitter:description"]']) ||
      readabilityResult?.article?.excerpt || ''
    ),
    published_time: cleanText(
      getMetaContent(['meta[property="article:published_time"]', 'time[datetime]']) ||
      readabilityResult?.article?.publishedTime || ''
    ),
    extraction_debug: {
      extraction_strategy_used: strategy,
      readability_attempted: readabilityResult?.attempted ?? false,
      readability_success:   readabilityResult?.success  ?? false,
      candidate_count:        rankedResult?.candidates?.length ?? 0,
      top_candidate_lengths:  rankedResult?.candidates?.slice(0, 5).map(c => c.length) ?? [],
      top_candidate_scores:   rankedResult?.candidates?.slice(0, 5).map(c => Math.round(c.score)) ?? [],
      article_tag_exists: !!document.querySelector('article'),
      main_tag_exists:    !!document.querySelector('main')
    }
  };
}

function hasEnoughContent(content, forceFull = false) {
  const combinedLength = cleanText(`${content.headline} ${content.snippet}`).length;
  if (combinedLength >= 60) return true;
  if (forceFull && content.snippet.length >= 40) return true;
  if (content.headline.length >= 24) return true;
  return false;
}

async function buildPayload(full = false) {
  if (isAccessChallengePage()) {
    return {
      error: 'Nudgement skipped an access challenge page.',
      debug: { url: location.href, host: location.hostname, reason: 'access-challenge' }
    };
  }
  const content = extractContent(full);
  if (!isSupportedSurface(content.surface) || isUnsupportedPage()) {
    return {
      error: 'Nudgement could not extract enough readable page content.',
      debug: { ...content.extraction_debug, url: content.url, host: content.host, surface: content.surface, headline: content.headline, reason: 'unsupported-surface' }
    };
  }
  if (!hasEnoughContent(content, full)) {
    return {
      error: 'Nudgement could not extract enough readable page content.',
      debug: { ...content.extraction_debug, url: content.url, host: content.host, surface: content.surface, headline: content.headline, reason: 'insufficient-readable-content' }
    };
  }
  return { action: 'analyze', ...content, fast: !full };
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.action !== 'get_current_article') return false;
  buildPayload(true).then((payload) => {
    if (payload.error) {
      sendResponse({ error: payload.error, reason: payload.debug?.reason || 'extraction-failed' });
      return;
    }
    if (payload.surface !== 'article') {
      sendResponse({ error: 'This page is not a supported news article.', reason: 'not-article' });
      return;
    }
    sendResponse({
      article: {
        url: payload.url,
        title: payload.headline,
        publisher: payload.site_name || payload.host,
        language: payload.language,
        byline: payload.byline,
        published_time: payload.published_time,
        excerpt: payload.excerpt,
        extraction_debug: payload.extraction_debug,
        surface: payload.surface,
        host: payload.host,
        article_text: cleanText(`${payload.headline}\n\n${payload.snippet}`).slice(0, 9000)
      }
    });
  }).catch(() => sendResponse({ error: 'Could not read this article.', reason: 'extraction-failed' }));
  return true;
});

// Notify the worker of article navigation. It checks the user's opt-in before
// requesting any text or sending it to the analysis provider.
let lastNotifiedUrl = '';
let observedUrl = '';
let visibleSince = 0;
function notifyArticleNavigation() {
  if (location.href !== observedUrl || document.visibilityState !== 'visible') {
    observedUrl = location.href;
    visibleSince = 0;
  }
  if (document.visibilityState !== 'visible') return;
  if (!visibleSince) visibleSince = Date.now();
  if (Date.now() - visibleSince < 5000 || location.href === lastNotifiedUrl ||
      detectSurface() !== 'article' || isUnsupportedPage() || isAccessChallengePage()) return;
  lastNotifiedUrl = location.href;
  chrome.runtime.sendMessage({ action: 'article_available' }).catch(() => {});
}
notifyArticleNavigation();
document.addEventListener('visibilitychange', notifyArticleNavigation);
setInterval(notifyArticleNavigation, 1000);
