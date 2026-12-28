#!/usr/bin/env node

// Exploratory local issue matching. Similarity ranks related article text; it
// does not classify stance or establish that two stories are the same event.
import { readFile } from 'node:fs/promises';
import { pipeline } from '@huggingface/transformers';

const inputPath = process.argv[2] || 'research/issue-match-probe.json';
const modelId = process.env.NUDGEMENT_EMBEDDING_MODEL || 'Mozilla/moz-embeddings-de-en';
const queryPrefix = process.env.NUDGEMENT_EMBEDDING_QUERY_PREFIX ?? 'query: ';
const pooling = process.env.NUDGEMENT_EMBEDDING_POOLING || 'mean';
const cases = JSON.parse(await readFile(inputPath, 'utf8'));
const embed = await pipeline('feature-extraction', modelId, { dtype: 'q8' });

function vector(tensor) {
  const rows = tensor.tolist();
  return Array.isArray(rows[0]?.[0]) ? rows[0][0] : rows[0];
}

function dot(a, b) {
  let score = 0;
  for (let i = 0; i < a.length; i++) score += a[i] * b[i];
  return score;
}

const results = [];
for (const testCase of cases) {
  const query = vector(await embed(`${queryPrefix}${testCase.target}`, { pooling, normalize: true }));
  const vectors = await Promise.all(testCase.items.map(async (item) => ({
    item,
    embedding: vector(await embed(item.text, { pooling, normalize: true }))
  })));
  const ranked = vectors
    .map(({ item, embedding }) => ({
      id: item.id,
      language: item.language,
      score: Number(dot(query, embedding).toFixed(4)),
      expectedRelevant: testCase.expected_relevant.includes(item.id)
    }))
    .sort((a, b) => b.score - a.score);
  const relevantRanks = ranked
    .map((item, index) => item.expectedRelevant ? index + 1 : null)
    .filter(Boolean);
  results.push({
    id: testCase.id,
    target: testCase.target,
    relevantRanks,
    ranking: ranked
  });
}

console.error(`Local issue-match model: ${modelId} (pooling=${pooling})`);
console.log(JSON.stringify(results, null, 2));
