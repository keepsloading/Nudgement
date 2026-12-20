#!/usr/bin/env node

// Local-only research probe: visit public articles with the unpacked extension,
// read bounded excerpts from temporary chrome.storage.local, and rank issue
// matches in memory. It prints no article text and deletes the temporary profile.
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { pipeline } from '@huggingface/transformers';

const extensionPath = path.resolve('nudgement-extension');
const embeddingModel = 'sirasagi62/granite-embedding-107m-multilingual-ONNX';
const articles = [
  {
    id: 'germany-nuclear-guardian',
    targetId: 'germany-nuclear',
    url: 'https://www.theguardian.com/commentisfree/2011/jun/20/germany-nuclear-power-renewable-energy'
  },
  {
    id: 'germany-nuclear-berliner',
    targetId: 'germany-nuclear',
    url: 'https://www.berliner-zeitung.de/article/atomkraft-yes-please-143670'
  },
  {
    id: 'germany-nuclear-focus',
    targetId: 'germany-nuclear',
    url: 'https://www.focus.de/politik/deutschland/meinung-strategischer-fehler-ja-deutschland-muss-zurueck-zu-atom_4cafd3a3-f9bb-402f-a86f-0ee220b5dda7.html'
  },
  {
    id: 'australia-nuclear-new-daily',
    targetId: 'australia-nuclear',
    url: 'https://www.thenewdaily.com.au/opinion/2024/02/29/alan-kohler-nuclear-power'
  },
  {
    id: 'australia-nuclear-guardian',
    targetId: 'australia-nuclear',
    url: 'https://www.theguardian.com/australia-news/commentisfree/article/2024/jun/20/peter-dutton-nuclear-power-plan-economic-disaster-australian-electricity-prices-opinion'
  },
  {
    id: 'uk-rwanda-guardian',
    targetId: 'uk-rwanda',
    url: 'https://www.theguardian.com/commentisfree/2022/jun/06/the-guardian-view-on-deportations-to-rwanda-cut-out-the-stunts'
  },
  {
    id: 'uk-rwanda-guardian-explainer',
    targetId: 'uk-rwanda',
    url: 'https://www.theguardian.com/uk-news/2022/apr/14/rwanda-asylum-plan-who-does-it-target-and-is-it-going-to-happen'
  },
  {
    id: 'uk-rwanda-sky-report',
    targetId: 'uk-rwanda',
    url: 'https://news.sky.com/story/rwanda-deportations-one-asylum-seeker-loses-legal-challenge-against-removal-to-african-nation-12633715'
  },
  {
    id: 'uk-rwanda-scotsman',
    targetId: 'uk-rwanda',
    url: 'https://www.scotsman.com/news/opinion/columnists/rwanda-asylum-seekers-scheme-uk-must-ignore-hypocritical-united-nations-and-press-on-with-rishi-sunaks-plan-to-stop-the-boats-dr-azeem-ibrahim-4602496'
  }
];
const targets = {
  'germany-nuclear': [
    'Should Germany keep or restart civilian nuclear power instead of fully phasing it out?',
    'Germany’s nuclear phase-out and debate over keeping or restarting civilian nuclear power.',
    'German nuclear energy policy: shutting down, extending, or restarting nuclear power plants.'
  ],
  'uk-rwanda': [
    'Should the UK transfer asylum seekers to Rwanda to deter Channel crossings?',
    'The UK Rwanda asylum plan: deporting asylum seekers to Rwanda as a deterrent to Channel crossings.',
    'UK policy debate about sending asylum seekers to Rwanda instead of processing claims in Britain.'
  ],
  'australia-nuclear': [
    'Australia’s debate over civilian nuclear power, including the Coalition’s 2024 plan.',
    'Australia nuclear power: the legal ban and the proposal to build seven civilian nuclear stations.'
  ]
};
// Small, transparent retrieval baseline for this two-issue probe only.
// Each group is one identifying concept; at least one term per group should appear.
const issueAnchorGroups = {
  'germany-nuclear': [
    ['germany', 'german', 'deutschland'],
    ['nuclear', 'atomic', 'kernkraft', 'atomkraft']
  ],
  'uk-rwanda': [
    ['rwanda'],
    ['asylum', 'deport', 'migrant', 'migration']
  ],
  'australia-nuclear': [
    ['australia', 'australian'],
    ['nuclear', 'reactor', 'atomic']
  ]
};
const profileDir = await mkdtemp(path.join(tmpdir(), 'nudgement-live-probe-'));
let context;

function articleKey(value) {
  const url = new URL(value);
  url.hash = '';
  for (const key of [...url.searchParams.keys()]) {
    if (/^(utm_|fbclid|gclid|ref$|__cf_chl|captcha|challenge|token|session)/i.test(key)) url.searchParams.delete(key);
  }
  return `${url.origin}${url.pathname}`.replace(/\/$/, '');
}

function safeUrl(value) {
  try {
    const url = new URL(value);
    url.hash = '';
    for (const key of [...url.searchParams.keys()]) {
      if (/^(utm_|fbclid|gclid|ref$|__cf_chl|captcha|challenge|token|session)/i.test(key)) url.searchParams.delete(key);
    }
    return url.href;
  } catch {
    return value;
  }
}

function vector(tensor) {
  const rows = tensor.tolist();
  return Array.isArray(rows[0]?.[0]) ? rows[0][0] : rows[0];
}

function dot(a, b) {
  let score = 0;
  for (let i = 0; i < a.length; i++) score += a[i] * b[i];
  return score;
}

function matchedAnchorGroups(text, groups) {
  const normalized = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  return groups.filter((group) => group.some((term) => normalized.includes(term))).length;
}

async function getHistory(worker) {
  return worker.evaluate(async () => {
    const { nudge_history: history = [] } = await chrome.storage.local.get('nudge_history');
    return history;
  });
}

async function findCaptured(worker, pageUrl, timeoutMs = 20_000) {
  const wanted = articleKey(pageUrl);
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const history = await getHistory(worker);
    const entry = history.find((item) => item.surface === 'article' && articleKey(item.url) === wanted);
    if (entry) return entry;
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  return null;
}

async function inspectPage(page) {
  return page.evaluate(() => {
    const title = (document.title || '').trim();
    const body = (document.body?.innerText || '').slice(0, 1800).toLowerCase();
    const titleChallenge = /^(sorry, you have been blocked|client challenge|access denied|attention required|request blocked|security check|just a moment)(\b|$)/i.test(title);
    const strongChallengeMarkers = [
      /verify (that )?you are human/,
      /enable javascript and cookies to continue/,
      /you have been blocked/,
      /cloudflare ray id/,
      /your request (has been|was) blocked/,
      /security service.{0,80}(blocked|access)/
    ];
    const secondaryMarkers = [/automated requests/, /unusual traffic/, /access denied/];
    const bodyChallenge = strongChallengeMarkers.some((marker) => marker.test(body)) ||
      (body.length < 650 && secondaryMarkers.filter((marker) => marker.test(body)).length >= 2);
    const ogType = document.querySelector('meta[property="og:type"]')?.getAttribute('content')?.toLowerCase() || '';
    const path = location.pathname.toLowerCase();
    const articleLike = ogType === 'article' || Boolean(document.querySelector('article')) ||
      /\/(blog|news|story)(\/|$)/.test(path);
    return { title, challenge: titleChallenge || bodyChallenge, articleLike, url: location.href };
  });
}

function countBy(items, key) {
  const counts = {};
  for (const item of items) {
    const value = item[key] || 'unknown';
    counts[value] = (counts[value] || 0) + 1;
  }
  return counts;
}

try {
  context = await chromium.launchPersistentContext(profileDir, {
    channel: 'chromium',
    headless: true,
    args: [
      `--disable-extensions-except=${extensionPath}`,
      `--load-extension=${extensionPath}`
    ]
  });
  let [worker] = context.serviceWorkers();
  if (!worker) worker = await context.waitForEvent('serviceworker');
  const captured = [];
  const attempts = [];

  for (const article of articles) {
    let attempt = { id: article.id, targetId: article.targetId, url: safeUrl(article.url) };
    let page;
    try {
      page = await context.newPage();
      const response = await page.goto(article.url, { waitUntil: 'domcontentloaded', timeout: 35_000 });
      if (!response && !/^https?:/i.test(page.url())) {
        attempt.status = 'navigation_error';
        attempt.reason = 'Navigation did not reach an HTTP page';
      } else if (response && response.status() >= 400 && ![401, 403, 429].includes(response.status())) {
        attempt.status = 'navigation_error';
        attempt.httpStatus = response.status();
      } else {
        const pageState = await inspectPage(page);
        attempt.url = safeUrl(pageState.url);
        if (pageState.challenge || [401, 403, 429].includes(response?.status())) {
          attempt.status = 'access_challenge';
        } else {
          const entry = await findCaptured(worker, page.url());
          if (entry && entry.excerpt.length >= 120) {
            const wordCount = entry.excerpt.split(/\s+/).filter(Boolean).length;
            const anchorGroups = issueAnchorGroups[article.targetId];
            const capture = {
              id: article.id,
              targetId: article.targetId,
              url: safeUrl(entry.url),
              title: entry.title || '',
              titleAnchorGroupsMatched: matchedAnchorGroups(entry.title || '', anchorGroups),
              excerptAnchorGroupsMatched: matchedAnchorGroups(entry.excerpt, anchorGroups),
              domain: entry.domain,
              language: entry.language || '',
              wordCount,
              extractionMethod: entry.extractionMethod || ''
            };
            captured.push({ ...capture, excerpt: entry.excerpt });
            attempt = { ...capture, status: 'captured' };
          } else if (!pageState.articleLike) {
            attempt.status = 'not_article';
          } else {
            attempt.status = 'insufficient_text';
            if (entry) {
              attempt.wordCount = entry.excerpt.split(/\s+/).filter(Boolean).length;
              attempt.extractionMethod = entry.extractionMethod || '';
              attempt.language = entry.language || '';
            }
          }
        }
      }
    } catch (error) {
      attempt.status = 'navigation_error';
      attempt.reason = error.message.split('\n')[0].replace(/https?:\/\/\S+/gi, '[URL]');
    } finally {
      if (page) {
        try {
          await page.close();
        } catch {}
      }
      attempts.push(attempt);
    }
  }

  const capturedAttempts = attempts.filter((attempt) => attempt.status === 'captured');
  const statusNames = ['captured', 'access_challenge', 'insufficient_text', 'not_article', 'navigation_error'];
  const statusCounts = Object.fromEntries(statusNames.map((status) => [status, 0]));
  for (const attempt of attempts) statusCounts[attempt.status] += 1;
  const capturedLanguageCounts = countBy(capturedAttempts.map((item) => ({ language: item.language })), 'language');
  const capturedMethodCounts = countBy(capturedAttempts.map((item) => ({ extractionMethod: item.extractionMethod })), 'extractionMethod');

  let rankings = [];
  let rankingError;
  if (captured.length) {
    try {
      const embed = await pipeline('feature-extraction', embeddingModel, { dtype: 'q8' });
      const queryVectors = new Map();
      for (const [targetId, queries] of Object.entries(targets)) {
        queryVectors.set(targetId, await Promise.all(queries.map(async (query) => ({
          query,
          vector: vector(await embed(query, { pooling: 'cls', normalize: true }))
        }))));
      }
      const articleVectors = await Promise.all(captured.map(async (article) => ({
        article,
        bodyVector: vector(await embed(article.excerpt, { pooling: 'cls', normalize: true })),
        titleBodyVector: vector(await embed(`${article.title}. ${article.excerpt}`, { pooling: 'cls', normalize: true }))
      })));
      rankings = Object.entries(targets).flatMap(([targetId]) =>
        queryVectors.get(targetId).map(({ query, vector: queryVector }) => {
          const bodyOnly = articleVectors
            .map(({ article, bodyVector }) => ({
              id: article.id,
              score: Number(dot(queryVector, bodyVector).toFixed(4)),
              expectedMatch: article.targetId === targetId
            }))
            .sort((a, b) => b.score - a.score);
          const titleAndBody = articleVectors
            .map(({ article, titleBodyVector }) => ({
              id: article.id,
              score: Number(dot(queryVector, titleBodyVector).toFixed(4)),
              anchorGroupsMatched: matchedAnchorGroups(`${article.title}. ${article.excerpt}`, issueAnchorGroups[targetId]),
              expectedMatch: article.targetId === targetId
            }));
          const anchorsFirst = [...titleAndBody]
            .sort((a, b) => b.anchorGroupsMatched - a.anchorGroupsMatched || b.score - a.score);
          titleAndBody.sort((a, b) => b.score - a.score);
          return {
            targetId,
            query,
            bodyOnlyTop: bodyOnly.slice(0, 3),
            titleAndBodyTop: titleAndBody.slice(0, 3),
            anchorsFirstTop: anchorsFirst.slice(0, 3)
          };
        })
      );
    } catch (error) {
      rankingError = error.message.split('\n')[0];
    }
  }

  const report = {
    generatedAt: new Date().toISOString(),
    ...(captured.length ? { model: embeddingModel, pooling: 'cls' } : {}),
    summary: {
      attempted: attempts.length,
      byStatus: statusCounts,
      capturedByLanguage: capturedLanguageCounts,
      capturedByExtractionMethod: capturedMethodCounts
    },
    attempts,
    rankings,
    ...(rankingError ? { rankingError } : {})
  };
  const serialized = `${JSON.stringify(report, null, 2)}\n`;
  await writeFile(path.resolve('research/live-capture-audit.json'), serialized);
  console.log(serialized);
} finally {
  if (context) await context.close();
  await rm(profileDir, { recursive: true, force: true });
}
