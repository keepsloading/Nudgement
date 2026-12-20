#!/usr/bin/env node

// Research-only evaluation for target-conditioned article stance.
// Aggregate output intentionally excludes article text and individual URLs.
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { pipeline } from '@huggingface/transformers';

export const LABELS = ['supports', 'opposes', 'mixed', 'unclear'];
export const PREDICTION_LABELS = [...LABELS, 'abstain'];

const MODEL_ALIASES = {
  minilm: 'onnx-community/multilingual-MiniLMv2-L6-mnli-xnli-ONNX',
  horizon: 'Horizon-Labs/multilingual-zeroshot-small'
};

export function resolveModelId(selection) {
  return process.env.NUDGEMENT_MODEL_ID || MODEL_ALIASES[selection] || selection;
}

function usage() {
  return [
    'Usage: node research/evaluate-stance.mjs --input <corpus.json> [--model minilm|horizon|<model-id>] [--min-score <0..1>]',
    'Input: an array of { id, issue?, question, text|excerpt, label, language? } records.',
    'Output: aggregate metrics only. Article text and URLs are never printed.'
  ].join('\n');
}

export function parseArgs(argv) {
  const options = { input: '', model: 'minilm', minScore: null };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--help' || arg === '-h') return { ...options, help: true };
    if (!['--input', '--model', '--min-score'].includes(arg)) {
      throw new Error(`Unknown option: ${arg}`);
    }
    const value = argv[index + 1];
    if (!value || value.startsWith('--')) throw new Error(`Missing value for ${arg}`);
    index += 1;
    if (arg === '--input') options.input = value;
    else if (arg === '--model') options.model = value;
    else {
      const minScore = Number(value);
      if (!Number.isFinite(minScore) || minScore < 0 || minScore > 1) {
        throw new Error('--min-score must be a number between 0 and 1');
      }
      options.minScore = minScore;
    }
  }
  if (!options.input) throw new Error('Missing --input');
  return options;
}

export function validateRecords(input) {
  if (!Array.isArray(input) || input.length === 0) {
    throw new Error('Input must be a non-empty JSON array.');
  }
  return input.map((record, index) => {
    const text = [record?.text, record?.excerpt].find((value) => typeof value === 'string' && value.trim());
    if (!record || typeof record.question !== 'string' || !record.question.trim() ||
        typeof text !== 'string' || !text.trim() || !LABELS.includes(record.label)) {
      throw new Error(`Record ${index + 1} needs question, text (or excerpt), and a valid label.`);
    }
    return {
      id: typeof record.id === 'string' ? record.id : `record-${index + 1}`,
      issue: typeof record.issue === 'string' && record.issue.trim() ? record.issue.trim() : 'unspecified',
      language: typeof record.language === 'string' && record.language.trim() ? record.language.trim() : 'unspecified',
      question: record.question.trim(),
      text: text.trim(),
      label: record.label
    };
  });
}

function countMetrics(records) {
  const confusion = Object.fromEntries(LABELS.map((actual) => [
    actual,
    Object.fromEntries(PREDICTION_LABELS.map((predicted) => [predicted, 0]))
  ]));
  const byLabel = Object.fromEntries(LABELS.map((label) => [label, { precision: 0, recall: 0, truePositive: 0, predicted: 0, actual: 0 }]));

  for (const record of records) {
    confusion[record.actual][record.predicted] += 1;
    byLabel[record.actual].actual += 1;
    if (record.predicted !== 'abstain') byLabel[record.predicted].predicted += 1;
    if (record.actual === record.predicted) byLabel[record.actual].truePositive += 1;
  }

  for (const label of LABELS) {
    const metrics = byLabel[label];
    metrics.precision = metrics.predicted ? metrics.truePositive / metrics.predicted : null;
    metrics.recall = metrics.actual ? metrics.truePositive / metrics.actual : null;
  }

  const correct = records.filter((record) => record.actual === record.predicted).length;
  const abstained = records.filter((record) => record.predicted === 'abstain').length;
  return {
    total: records.length,
    correct,
    accuracy: records.length ? correct / records.length : null,
    abstained,
    abstentionRate: records.length ? abstained / records.length : null,
    predictedUnclear: records.filter((record) => record.predicted === 'unclear').length,
    confusion,
    perLabel: byLabel
  };
}

export function summarizePredictions(records) {
  const aggregate = countMetrics(records);
  const groupBy = (key) => Object.fromEntries(
    [...new Set(records.map((record) => record[key]))]
      .sort((a, b) => a.localeCompare(b))
      .map((value) => [value, countMetrics(records.filter((record) => record[key] === value))])
  );
  return {
    total: aggregate.total,
    correct: aggregate.correct,
    accuracy: aggregate.accuracy,
    abstained: aggregate.abstained,
    abstentionRate: aggregate.abstentionRate,
    predictedUnclear: aggregate.predictedUnclear,
    confusion: aggregate.confusion,
    perLabel: aggregate.perLabel,
    byIssue: groupBy('issue'),
    byLanguage: groupBy('language')
  };
}

function hypothesesFor(question) {
  return {
    supports: `The article argues in favor of this position: ${question}`,
    opposes: `The article argues against this position: ${question}`,
    mixed: `The article gives substantial arguments both for and against this position: ${question}`,
    unclear: `The article does not take a clear position on this question: ${question}`
  };
}

export async function evaluate(records, modelId, minScore = null) {
  const classify = await pipeline('zero-shot-classification', modelId, { dtype: 'q8' });
  const predictions = [];
  for (const record of records) {
    const hypotheses = hypothesesFor(record.question);
    const hypothesisValues = LABELS.map((label) => hypotheses[label]);
    const result = await classify(record.text, hypothesisValues, {
      hypothesis_template: '{}',
      multi_label: true
    });
    if (!Array.isArray(result?.labels) || !Array.isArray(result?.scores) || !result.labels.length) {
      throw new Error('The selected model returned no stance predictions.');
    }
    const topHypothesis = result.labels[0];
    const topScore = result.scores[0];
    const predictedLabel = LABELS.find((label) => hypotheses[label] === topHypothesis) || 'unclear';
    predictions.push({
      actual: record.label,
      predicted: minScore !== null && topScore < minScore ? 'abstain' : predictedLabel,
      issue: record.issue,
      language: record.language
    });
  }
  return summarizePredictions(predictions);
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

  let input;
  try {
    input = JSON.parse(await readFile(options.input, 'utf8'));
  } catch {
    throw new Error('Could not read or parse the input JSON.');
  }
  const records = validateRecords(input);
  const modelId = resolveModelId(options.model);
  const metrics = await evaluate(records, modelId, options.minScore);
  console.log(JSON.stringify({
    model: modelId,
    threshold: options.minScore,
    metrics
  }, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    // Do not include input values or article content in failures.
    console.error(error?.message || 'Evaluation failed.');
    process.exitCode = 1;
  });
}
