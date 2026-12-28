#!/usr/bin/env node

// Research-only live capture evaluation. Article excerpts are read from an
// isolated extension profile into memory, passed to the local evaluator, then
// discarded when the temporary profile is removed. Output omits URLs and text.
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';
import { evaluate, resolveModelId } from './evaluate-stance.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const defaultCorpusPath = path.join(repoRoot, 'research/stance-evaluation-corpus.json');
const extensionPath = path.join(repoRoot, 'nudgement-extension');
const CAPTURE_TIMEOUT_MS = 20_000;
const NAVIGATION_TIMEOUT_MS = 35_000;
const STATUS_NAMES = ['captured', 'access_challenge', 'insufficient_text', 'not_article', 'navigation_error'];

function usage() {
  return [
    'Usage: node research/run-live-stance-eval.mjs [--input <corpus.json>] [--model minilm|horizon|<model-id>] [--min-score <0..1>]',
    'Visits corpus URLs with Nudgement in a temporary Chromium profile, then evaluates captured excerpts locally.',
    'Output lists capture status by corpus ID and aggregate metrics only; it does not print URLs or article text.'
  ].join('\n');
}

function parseArgs(argv) {
  const options = { input: defaultCorpusPath, model: 'minilm', minScore: null, help: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--help' || arg === '-h') {
      options.help = true;
      return options;
    }
    if (!['--input', '--model', '--min-score'].includes(arg)) throw new Error(`Unknown option: ${arg}`);
    const value = argv[index + 1];
    if (!value || value.startsWith('--')) throw new Error(`Missing value for ${arg}`);
    index += 1;
    if (arg === '--input') options.input = path.resolve(value);
    else if (arg === '--model') options.model = value;
    else {
      options.minScore = Number(value);
      if (!Number.isFinite(options.minScore) || options.minScore < 0 || options.minScore > 1) {
        throw new Error('--min-score must be a number between 0 and 1');
      }
    }
  }
  return options;
}

function normalizeUrl(value) {
  try {
    const url = new URL(value);
    url.hash = '';
    for (const key of [...url.searchParams.keys()]) {
      if (/^(utm_|fbclid|gclid|ref$)/i.test(key)) url.searchParams.delete(key);
    }
    return url.href;
  } catch {
    return '';
  }
}

function validateCorpus(corpus) {
  if (!Array.isArray(corpus?.questions) || !Array.isArray(corpus?.articles) || corpus.articles.length === 0) {
    throw new Error('Corpus must contain non-empty "questions" and "articles" arrays.');
  }
  const questions = new Map(corpus.questions.map((question) => [question.id, question.question]));
  const ids = new Set();
  return corpus.articles.map((article, index) => {
    if (!article || typeof article.id !== 'string' || ids.has(article.id)) {
      throw new Error(`Corpus article ${index + 1} needs a unique string id.`);
    }
    ids.add(article.id);
    const url = normalizeUrl(article.url);
    const question = questions.get(article.question_id);
    if (!url || !/^https?:$/.test(new URL(url).protocol) || !question ||
        !['supports', 'opposes', 'mixed', 'unclear'].includes(article.label)) {
      throw new Error(`Corpus article ${index + 1} has invalid URL, question reference, or label.`);
    }
    return {
      id: article.id,
      url,
      issue: article.question_id,
      question,
      label: article.label,
      language: article.language || 'unspecified'
    };
  });
}

function articleKey(value) {
  const normalized = normalizeUrl(value);
  if (!normalized) return '';
  const url = new URL(normalized);
  return `${url.origin}${url.pathname}`.replace(/\/$/, '');
}

async function getCapturedExcerpt(worker, expectedUrl) {
  return worker.evaluate((urlToFind) => {
    function key(value) {
      try {
        const url = new URL(value);
        url.hash = '';
        for (const name of [...url.searchParams.keys()]) {
          if (/^(utm_|fbclid|gclid|ref$)/i.test(name)) url.searchParams.delete(name);
        }
        return `${url.origin}${url.pathname}`.replace(/\/$/, '');
      } catch {
        return '';
      }
    }
    const expectedKey = key(urlToFind);
    return chrome.storage.local.get('nudge_history').then(({ nudge_history: history = [] }) => {
      const item = history.find((entry) => entry?.surface === 'article' && key(entry.url) === expectedKey);
      if (!item) return null;
      return { excerpt: typeof item.excerpt === 'string' ? item.excerpt : '' };
    });
  }, expectedUrl);
}

async function waitForCapturedExcerpt(worker, expectedUrl) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < CAPTURE_TIMEOUT_MS) {
    const capture = await getCapturedExcerpt(worker, expectedUrl);
    if (capture) return capture;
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
    const articleLike = ogType === 'article' || Boolean(document.querySelector('article')) ||
      /\/(blog|news|story)(\/|$)/i.test(location.pathname);
    return { challenge: titleChallenge || bodyChallenge, articleLike };
  });
}

function countStatuses(statuses) {
  const counts = Object.fromEntries(STATUS_NAMES.map((status) => [status, 0]));
  for (const item of statuses) counts[item.status] += 1;
  return counts;
}

async function run(options) {
  let corpus;
  try {
    corpus = JSON.parse(await readFile(options.input, 'utf8'));
  } catch {
    throw new Error('Could not read or parse the corpus JSON.');
  }
  const articles = validateCorpus(corpus);
  const profileDir = await mkdtemp(path.join(tmpdir(), 'nudgement-stance-eval-'));
  let context;
  const statuses = [];
  const evaluable = [];
  let evaluationMetrics = null;
  let evaluationStatus = 'not_run';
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

    for (const article of articles) {
      let page;
      let status = 'navigation_error';
      try {
        page = await context.newPage();
        const response = await page.goto(article.url, {
          waitUntil: 'domcontentloaded',
          timeout: NAVIGATION_TIMEOUT_MS
        });
        if ([401, 403, 429].includes(response?.status())) {
          status = 'access_challenge';
        } else if (response && response.status() >= 400) {
          status = 'navigation_error';
        } else if (!response && !/^https?:/i.test(page.url())) {
          status = 'navigation_error';
        } else {
          const pageState = await inspectPage(page);
          if (pageState.challenge) {
            status = 'access_challenge';
          } else if (!pageState.articleLike) {
            status = 'not_article';
          } else {
            const capture = await waitForCapturedExcerpt(worker, article.url);
            if (!capture || !capture.excerpt.trim()) {
              status = 'insufficient_text';
            } else if (capture.excerpt.trim().length < 120) {
              status = 'insufficient_text';
            } else {
              status = 'captured';
              evaluable.push({
                id: article.id,
                issue: article.issue,
                language: article.language,
                question: article.question,
                text: capture.excerpt,
                label: article.label
              });
            }
          }
        }
      } catch {
        status = 'navigation_error';
      } finally {
        if (page) {
          try { await page.close(); } catch {}
        }
        statuses.push({ id: article.id, status });
      }
    }

    if (evaluable.length) {
      try {
        const modelId = resolveModelId(options.model);
        evaluationMetrics = await evaluate(evaluable, modelId, options.minScore);
        evaluationStatus = 'complete';
      } catch {
        evaluationStatus = 'failed';
      }
    }
  } finally {
    if (context) {
      try { await context.close(); } catch {}
    }
    await rm(profileDir, { recursive: true, force: true });
  }

  return {
    captureStatuses: statuses,
    captureCounts: countStatuses(statuses),
    evaluationStatus,
    metrics: evaluationMetrics
  };
}

async function main() {
  let options;
  try {
    options = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(`${error.message}\n${usage()}`);
    process.exitCode = 2;
    return;
  }
  if (options.help) {
    console.log(usage());
    return;
  }
  try {
    const report = await run(options);
    console.log(JSON.stringify(report, null, 2));
    if (report.evaluationStatus === 'failed') process.exitCode = 1;
  } catch (error) {
    console.error(error?.message || 'Live evaluation failed.');
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
