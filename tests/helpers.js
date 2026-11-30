'use strict';

const { CATEGORIES } = require('../server/scoring');

/** Builds a valid raw evaluation where each side gets the given fraction of max per category. */
function rawEvaluation({ a = 0.5, b = 0.5 } = {}) {
  const side = (fraction) => ({
    scores: Object.fromEntries(
      CATEGORIES.map((c) => [c.id, { score: Math.round(c.max * fraction), reason: `Reason for ${c.id}` }])
    ),
    strengths: ['Clear task'],
    improvement: 'Add an audience.',
    revisedPrompt: 'Improved prompt text'
  });
  return { prompts: { a: side(a), b: side(b) }, winnerRationale: 'Prompt A gave more context than Prompt B.' };
}

const validBody = (overrides = {}) => ({
  mode: 'demo',
  title: 'Test battle',
  challenge: 'Summarize a long meeting and identify decisions and action items.',
  task: 'Produce a summary, decisions and action items with owners.',
  names: { a: 'Ada', b: 'Grace' },
  prompts: {
    a: 'Summarize the meeting transcript below for the leadership team. List decisions and action items with owners in bullets, under 200 words.',
    b: 'summarize this meeting please'
  },
  ...overrides
});

const liveConfig = (overrides = {}) => ({
  port: 0,
  provider: 'openai',
  apiKey: 'sk-test-secret',
  model: 'test-model',
  baseUrl: 'https://example.invalid/v1',
  timeoutMs: 200,
  configured: true,
  missing: [],
  problem: null,
  limits: require('../server/config').LIMITS,
  ...overrides
});

module.exports = { rawEvaluation, validBody, liveConfig };
