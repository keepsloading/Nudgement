const test = require('node:test');
const assert = require('node:assert/strict');
const { summarize } = require('../nudgement-extension/reading-patterns.js');

const now = Date.now();
function article(id, domain, position, issue = 'The city should expand rail', extra = {}) {
  return {
    timestamp: now - 1000, surface: 'article', url: 'https://' + domain + '/' + id,
    domain, title: 'Article ' + id,
    perspective: { issue, position, evidence: 'A quote from the article.' }, ...extra
  };
}

test('compares grounded positions on the same claim across sources', () => {
  const result = summarize([
    article(1, 'a.example', 'supports'),
    article(2, 'b.example', 'opposes', 'The city should expand rail?'),
    article(3, 'a.example', 'supports')
  ], now);
  assert.equal(result.total, 3);
  assert.equal(result.comparable.length, 1);
  assert.deepEqual(result.comparable[0].counts, { supports: 2, opposes: 1, mixed: 0 });
  assert.equal(result.comparable[0].sources, 2);
});

test('does not compare different claims, missing evidence, stale or duplicate articles', () => {
  const first = article(1, 'a.example', 'supports');
  const result = summarize([
    first, first, article(2, 'b.example', 'opposes', 'The city should not expand rail'),
    article(3, 'b.example', 'unclear'),
    article(4, 'b.example', 'supports', undefined, { perspective: { issue: 'The city should expand rail', position: 'supports' } }),
    article(5, 'b.example', 'supports', undefined, { timestamp: now - 8 * 86400000 })
  ], now);
  assert.equal(result.total, 4);
  assert.equal(result.analyzed, 2);
  assert.equal(result.comparable.length, 0);
});

test('reports single-source concentration but requires at least three articles', () => {
  assert.equal(summarize([1, 2, 3].map(id => article(id, 'a.example', 'supports')), now).comparable[0].sources, 1);
  assert.equal(summarize([article(1, 'a.example', 'supports'), article(2, 'b.example', 'supports')], now).comparable.length, 0);
});
