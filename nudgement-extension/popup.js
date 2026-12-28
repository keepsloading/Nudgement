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
  const $patterns = document.getElementById('patterns');
  const $patternList = document.getElementById('pattern-list');
  const $patternEmpty = document.getElementById('pattern-empty');
  const $sourcePattern = document.getElementById('source-pattern');
  const $findRelated = document.getElementById('find-related');
  const $relatedOrigin = document.getElementById('related-origin');
  let currentArticle = null;
  let currentResult = null;
  let generation = 0;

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
    $relatedSection.hidden = !['supports', 'opposes'].includes(result.current.position);
    $findRelated.hidden = $relatedSection.hidden;
    $relatedOrigin.hidden = !result.source;
    $relatedOrigin.textContent = result.source === 'history' ? 'From your reading history' : 'Online search';
    if (result.related_status === 'not_requested') return;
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
    const request = ++generation;
    currentArticle = null;
    currentResult = null;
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
      setState('Checking position…', false, true);

      await sendRuntimeMessage({
        action: 'analyze',
        ...article,
        headline: article.title,
        site_name: article.publisher,
        snippet: article.article_text
      }).catch(() => {});
      loadHistory();

      const analysis = await sendRuntimeMessage({ action: 'analyze_perspectives', article });
      if (request !== generation) return;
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
      currentArticle = article;
      currentResult = analysis.result;
      setState('');
      await sendRuntimeMessage({
        action: 'save_perspective', url: article.url,
        perspective: { issue: analysis.result.issue, search_query: analysis.result.search_query, ...analysis.result.current }
      }).catch(() => {});
      loadHistory();
    } catch {
      if (request === generation) setState('Could not connect to position analysis.', true);
    }
  }

  $findRelated.addEventListener('click', async () => {
    if (!currentArticle || !currentResult) return;
    const request = generation;
    $findRelated.disabled = true;
    $findRelated.textContent = 'Finding coverage…';
    $relatedList.replaceChildren();
    try {
      const response = await sendRuntimeMessage({
        action: 'find_related', issue: currentResult.issue, position: currentResult.current.position,
        query: currentResult.search_query || '', url: currentArticle.url
      });
      if (request !== generation) return;
      if (!response?.related) throw new Error('Coverage unavailable');
      renderResult(currentArticle, { ...currentResult, ...response.related });
    } catch {
      if (request !== generation) return;
      const row = document.createElement('li');
      row.className = 'empty-related';
      row.textContent = 'Related coverage is unavailable right now.';
      $relatedList.appendChild(row);
    } finally {
      $findRelated.disabled = false;
      $findRelated.textContent = 'Find another viewpoint';
    }
  });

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
      $sourcePattern.hidden = recent.length < 3 || ranked.length === 0;
      if (!$sourcePattern.hidden) {
        const [domain, count] = ranked[0];
        $sourcePattern.textContent = count === recent.length
          ? `All ${count} recorded articles came from ${domain}.`
          : `${count} of ${recent.length} recorded articles came from ${domain}.`;
      }
      const summary = NudgementReadingPatterns.summarize(response?.history || []);
      document.getElementById('pattern-coverage').textContent =
        `${summary.analyzed} of ${summary.total} recorded articles have a position with evidence.`;
      $patterns.hidden = summary.comparable.length === 0;
      $patternEmpty.hidden = summary.comparable.length > 0;
      $patternEmpty.textContent = 'No comparable claims yet. At least three analyzed articles on the same claim are needed.';
      $patternList.replaceChildren();
      for (const group of summary.comparable.slice(0, 5)) {
        const item = document.createElement('div');
        item.className = 'pattern-group';
        const title = document.createElement('p');
        title.className = 'pattern-title';
        title.textContent = group.issue;
        const counts = document.createElement('p');
        counts.className = 'pattern-note';
        counts.textContent = `${group.counts.supports} support · ${group.counts.opposes} oppose · ${group.counts.mixed} mixed · ${group.sources} sources`;
        const details = document.createElement('details');
        const summary = document.createElement('summary');
        summary.textContent = 'Articles';
        details.appendChild(summary);
        for (const article of group.articles) {
          const row = document.createElement('p');
          const link = document.createElement('a');
          const url = safeHttpUrl(article.url);
          if (!url) continue;
          link.href = url;
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          link.textContent = article.title;
          row.append(link, document.createTextNode(` · ${article.domain} · ${positionLabels[article.position]}`));
          const evidence = document.createElement('details');
          evidence.className = 'evidence';
          const label = document.createElement('summary');
          label.textContent = 'Evidence';
          const quote = document.createElement('p');
          quote.textContent = article.evidence;
          evidence.append(label, quote);
          details.append(row, evidence);
        }
        item.append(title, counts, details);
        $patternList.appendChild(item);
      }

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
  const $autoTrack = document.getElementById('auto-track');
  const $trackingMessage = document.getElementById('tracking-message');
  sendRuntimeMessage({ action: 'get_tracking' }).then(response => {
    $autoTrack.checked = response?.enabled === true;
  }).catch(() => {});
  $autoTrack.addEventListener('change', async () => {
    const enabled = $autoTrack.checked;
    try {
      const response = await sendRuntimeMessage({ action: 'set_tracking', enabled });
      if (!response?.ok) throw new Error('Could not save');
      $trackingMessage.textContent = enabled ? 'Automatic tracking enabled.' : 'Automatic tracking disabled.';
    } catch {
      $autoTrack.checked = !enabled;
      $trackingMessage.textContent = 'Could not save tracking settings.';
    }
  });
  document.getElementById('clear-history').addEventListener('click', async () => {
    if (!confirm('Clear all locally stored reading history?')) return;
    try {
      const response = await sendRuntimeMessage({ action: 'clear_history' });
      if (!response?.ok) throw new Error('Could not clear');
      $trackingMessage.textContent = 'Reading history cleared.';
      loadHistory();
    } catch {
      $trackingMessage.textContent = 'Could not clear reading history.';
    }
  });
  analyzeCurrentArticle();
  loadHistory();
});
