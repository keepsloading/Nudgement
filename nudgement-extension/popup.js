document.addEventListener('DOMContentLoaded', () => {
  const $state = document.getElementById('analysis-state');
  const $analysis = document.querySelector('.analysis');
  const $articleResult = document.getElementById('article-result');
  const $articleTitle = document.getElementById('article-title');
  const $articlePublisher = document.getElementById('article-publisher');
  const $positionBlock = document.getElementById('position-block');
  const $issue = document.getElementById('issue');
  const $position = document.getElementById('position');
  const $evidence = document.getElementById('current-evidence');
  const $evidenceText = document.getElementById('current-evidence-text');
  const $relatedSection = document.getElementById('related-section');
  const $relatedList = document.getElementById('related-list');
  const $articles = document.getElementById('article-count');
  const $sources = document.getElementById('source-count');
  const $overview = document.getElementById('overview');
  const $sourceTotal = document.getElementById('source-total');
  const $sourcesHeading = document.getElementById('sources-heading');
  const $list = document.getElementById('source-list');
  const $historyError = document.getElementById('error-msg');

  const positionLabels = {
    supports: 'Supports',
    opposes: 'Opposes',
    mixed: 'Mixed',
    unclear: 'No clear position'
  };

  function setState(message, isError = false, busy = false) {
    $state.textContent = message;
    $state.classList.toggle('state-error', isError);
    $analysis.setAttribute('aria-busy', String(busy));
  }

  function sendTabMessage(tabId, message) {
    return new Promise((resolve, reject) => {
      chrome.tabs.sendMessage(tabId, message, (response) => {
        if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
        else resolve(response);
      });
    });
  }

  function sendRuntimeMessage(message) {
    return new Promise((resolve, reject) => {
      chrome.runtime.sendMessage(message, (response) => {
        if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
        else resolve(response);
      });
    });
  }

  async function requestArticle(tab) {
    try {
      return await sendTabMessage(tab.id, { action: 'get_current_article' });
    } catch {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['Readability.js', 'extractor.js', 'content.js']
      });
      return sendTabMessage(tab.id, { action: 'get_current_article' });
    }
  }

  function safeHttpUrl(value) {
    try {
      const url = new URL(value);
      return ['http:', 'https:'].includes(url.protocol) ? url.href : '';
    } catch {
      return '';
    }
  }

  function addEvidence(parent, text, label = 'Evidence') {
    if (!text) return;
    const details = document.createElement('details');
    details.className = 'evidence';
    const summary = document.createElement('summary');
    summary.textContent = label;
    const paragraph = document.createElement('p');
    paragraph.textContent = text;
    details.append(summary, paragraph);
    parent.appendChild(details);
  }

  function renderResult(article, result) {
    $articleResult.hidden = false;
    $articleTitle.textContent = article.title;
    $articlePublisher.textContent = article.publisher || new URL(article.url).hostname.replace(/^www\./, '');
    $positionBlock.hidden = false;
    $issue.textContent = result.issue || '';
    $issue.hidden = !result.issue;
    $position.textContent = positionLabels[result.current.position] || 'No clear position';
    $evidence.hidden = !result.current.evidence;
    $evidenceText.textContent = result.current.evidence || '';
    $relatedList.replaceChildren();

    const alternatives = Array.isArray(result.alternatives) ? result.alternatives : [];
    $relatedSection.hidden = alternatives.length === 0 && result.related_status !== 'unavailable';
    for (const item of alternatives) {
      const url = safeHttpUrl(item.url);
      if (!url || !item.title) continue;
      const row = document.createElement('li');
      row.className = 'related-row';
      const link = document.createElement('a');
      link.className = 'related-title';
      link.href = url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = item.title;
      const meta = document.createElement('p');
      meta.className = 'related-meta';
      const publisher = document.createElement('span');
      publisher.textContent = item.publisher || new URL(url).hostname.replace(/^www\./, '');
      const position = document.createElement('span');
      position.className = 'related-position';
      position.textContent = positionLabels[item.position] || 'No clear position';
      meta.append(publisher, position);
      row.append(link, meta);
      if (item.evidence) addEvidence(row, item.evidence, 'Why');
      $relatedList.appendChild(row);
    }
    if (!$relatedList.children.length) {
      $relatedSection.hidden = false;
      const empty = document.createElement('li');
      empty.className = 'empty-related';
      empty.textContent = result.related_status === 'unavailable'
        ? 'Related coverage is unavailable right now.'
        : 'No related coverage found.';
      $relatedList.appendChild(empty);
    }
  }

  async function analyzeCurrentArticle() {
    $analysis.setAttribute('aria-busy', 'true');
    $articleResult.hidden = true;
    $positionBlock.hidden = true;
    $relatedSection.hidden = true;
    setState('Checking this page…', false, true);
    try {
      const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      if (!tab?.id || !safeHttpUrl(tab.url)) {
        setState('Open a news article to see its coverage.', true);
        return;
      }
      const response = await requestArticle(tab);
      if (!response?.article) {
        setState(response?.reason === 'not-article'
          ? 'Open a news article to see its coverage.'
          : 'Could not read an article on this page.', true);
        return;
      }
      const article = response.article;
      $articleResult.hidden = false;
      $articleTitle.textContent = article.title;
      $articlePublisher.textContent = article.publisher || new URL(article.url).hostname.replace(/^www\./, '');
      setState('Checking related coverage…', false, true);

      sendRuntimeMessage({
        action: 'analyze',
        ...article,
        headline: article.title,
        site_name: article.publisher,
        snippet: article.article_text
      }).catch(() => {});

      const analysis = await sendRuntimeMessage({ action: 'analyze_perspectives', article });
      if (analysis?.unavailable) {
        setState(analysis.reason === 'provider_not_configured'
          ? 'Position analysis is not set up yet.'
          : 'Position analysis is unavailable right now.', true);
        return;
      }
      if (!analysis?.result) {
        setState('No position result for this article.', true);
        return;
      }
      renderResult(article, analysis.result);
      setState('');
    } catch {
      setState('Could not connect to position analysis.', true);
    }
  }

  function loadHistory() {
    $historyError.hidden = true;
    chrome.runtime.sendMessage({ action: 'get_history' }, (response) => {
      if (chrome.runtime.lastError) {
        $historyError.textContent = 'Could not load your reading history.';
        $historyError.hidden = false;
        return;
      }

      const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
      const recent = (response?.history || []).filter((entry) =>
        entry.timestamp >= cutoff && entry.domain && entry.surface === 'article'
      );
      const counts = new Map();
      for (const entry of recent) {
        const domain = entry.domain.replace(/^www\./, '').toLowerCase();
        counts.set(domain, (counts.get(domain) || 0) + 1);
      }
      const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
      $articles.textContent = recent.length;
      $sources.textContent = ranked.length;
      $list.replaceChildren();
      $overview.hidden = recent.length === 0;
      $sourceTotal.hidden = ranked.length === 0;
      $sourcesHeading.hidden = ranked.length === 0;

      for (const [domain, count] of ranked.slice(0, 8)) {
        const row = document.createElement('li');
        row.className = 'source-row';
        const name = document.createElement('span');
        name.className = 'source-name';
        name.textContent = domain;
        const total = document.createElement('span');
        total.className = 'source-count';
        total.textContent = `${count} ${count === 1 ? 'article' : 'articles'}`;
        row.append(name, total);
        $list.appendChild(row);
      }
    });
  }

  document.getElementById('reload-btn').addEventListener('click', () => {
    analyzeCurrentArticle();
    loadHistory();
  });
  analyzeCurrentArticle();
  loadHistory();
});
