#!/usr/bin/env node

// Exploratory target-conditioned stance inference. This ranks hypotheses; its
// scores are not calibrated confidence and must not be surfaced to users.
import { readFile } from 'node:fs/promises';
import { pipeline } from '@huggingface/transformers';

const inputPath = process.argv[2];
const modelId = process.env.NUDGEMENT_MODEL_ID ||
  'onnx-community/multilingual-MiniLMv2-L6-mnli-xnli-ONNX';
if (!inputPath) {
  console.error('Usage: node research/run-local-nli.mjs <input.json>');
  console.error('Input: { target, text, hypotheses: { supports, opposes, mixed, unclear } } or an array.');
  process.exitCode = 2;
} else {
  console.error(`Using local NLI model: ${modelId}`);
  const input = JSON.parse(await readFile(inputPath, 'utf8'));
  const items = Array.isArray(input) ? input : [input];
  const classify = await pipeline(
    'zero-shot-classification',
    modelId,
    { dtype: 'q8' }
  );

  const output = [];
  for (const item of items) {
    if (!item?.target || !item?.text || !item?.hypotheses) {
      throw new Error('Each input needs "target", "text", and stance-specific "hypotheses".');
    }
    const labels = Object.values(item.hypotheses);
    const labelNames = Object.keys(item.hypotheses);
    const result = await classify(item.text, labels, {
      hypothesis_template: '{}',
      multi_label: true
    });
    output.push({
      id: item.id || null,
      target: item.target,
      predictions: result.labels.map((label, index) => ({
        stance: labelNames[labels.indexOf(label)],
        hypothesis: label,
        score: result.scores[index]
      }))
    });
  }
  process.stdout.write(`${JSON.stringify(output, null, 2)}\n`);
}
