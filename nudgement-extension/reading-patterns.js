// Compare only positions on the same explicitly stated proposition.
(function (root) {
  const positions = new Set(['supports', 'opposes', 'mixed']);
  function issueKey(issue) {
    return typeof issue === 'string'
      ? issue.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim().replace(/[.!?]+$/, '').trim()
      : '';
  }

  function summarize(history, now = Date.now()) {
    const cutoff = now - 7 * 24 * 60 * 60 * 1000;
    const articles = new Map();
    for (const entry of Array.isArray(history) ? history : []) {
      if (!entry || entry.surface !== 'article' || !entry.url || !entry.domain ||
          !Number.isFinite(entry.timestamp) || entry.timestamp < cutoff || entry.timestamp > now) continue;
      const previous = articles.get(entry.url);
      if (!previous || previous.timestamp <= entry.timestamp) articles.set(entry.url, entry);
    }
    const groups = new Map();
    let analyzed = 0;
    for (const entry of articles.values()) {
      const p = entry.perspective;
      const key = issueKey(p?.issue);
      if (!key || !positions.has(p?.position) || !p?.evidence) continue;
      analyzed++;
      if (!groups.has(key)) groups.set(key, { issue: p.issue, articles: [], counts: { supports: 0, opposes: 0, mixed: 0 }, sources: new Set() });
      const group = groups.get(key);
      const domain = entry.domain.toLowerCase().replace(/^www\./, '');
      group.sources.add(domain);
      group.counts[p.position]++;
      group.articles.push({ title: entry.title || domain, url: entry.url, domain, position: p.position, evidence: p.evidence });
    }
    const comparable = [...groups.values()]
      .filter(group => group.articles.length >= 3)
      .sort((a, b) => b.articles.length - a.articles.length)
      .map(group => ({ ...group, sources: group.sources.size }));
    return { total: articles.size, analyzed, comparable };
  }

  const api = { summarize, issueKey };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.NudgementReadingPatterns = api;
})(globalThis);
