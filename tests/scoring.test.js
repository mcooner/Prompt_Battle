'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  CATEGORIES,
  MAX_TOTAL,
  validateEvaluation,
  calculateTotal,
  decideWinner,
  buildResult
} = require('../server/scoring');
const { rawEvaluation } = require('./helpers');

const names = { a: 'Ada', b: 'Grace' };
const meta = { mode: 'demo', aiGenerated: false, label: 'DEMO' };

test('rubric adds up to 100 points', () => {
  assert.equal(MAX_TOTAL, 100);
  assert.deepEqual(CATEGORIES.map((c) => c.max), [20, 20, 15, 15, 15, 15]);
});

test('a well-formed evaluation validates', () => {
  const v = validateEvaluation(rawEvaluation());
  assert.equal(Object.keys(v.prompts.a.categories).length, CATEGORIES.length);
  assert.ok(v.winnerRationale);
});

test('rejects a score above its category maximum', () => {
  const raw = rawEvaluation();
  raw.prompts.a.scores.taskClarity.score = 21;
  assert.throws(() => validateEvaluation(raw), (e) => e.code === 'invalid_response' && /outside 0-20/.test(e.details.problems.join()));
});

test('rejects a negative score', () => {
  const raw = rawEvaluation();
  raw.prompts.b.scores.constraints.score = -1;
  assert.throws(() => validateEvaluation(raw), (e) => e.code === 'invalid_response');
});

test('rejects non-numeric and non-finite scores', () => {
  for (const bad of ['15', null, NaN, Infinity, undefined]) {
    const raw = rawEvaluation();
    raw.prompts.a.scores.desiredOutput.score = bad;
    assert.throws(() => validateEvaluation(raw), (e) => e.code === 'invalid_response', `score ${String(bad)}`);
  }
});

test('rejects a missing category, missing reason and missing text fields', () => {
  let raw = rawEvaluation();
  delete raw.prompts.a.scores.audiencePurpose;
  assert.throws(() => validateEvaluation(raw), (e) => e.code === 'invalid_response');

  raw = rawEvaluation();
  raw.prompts.b.scores.taskClarity.reason = '   ';
  assert.throws(() => validateEvaluation(raw), (e) => e.code === 'invalid_response');

  raw = rawEvaluation();
  raw.prompts.a.revisedPrompt = '';
  assert.throws(() => validateEvaluation(raw), (e) => e.code === 'invalid_response');

  raw = rawEvaluation();
  raw.winnerRationale = undefined;
  assert.throws(() => validateEvaluation(raw), (e) => e.code === 'invalid_response');

  raw = rawEvaluation();
  delete raw.prompts.b;
  assert.throws(() => validateEvaluation(raw), (e) => e.code === 'invalid_response');

  assert.throws(() => validateEvaluation(null), (e) => e.code === 'invalid_response');
  assert.throws(() => validateEvaluation([]), (e) => e.code === 'invalid_response');
});

test('fractional scores in range are rounded, never clamped', () => {
  const raw = rawEvaluation();
  raw.prompts.a.scores.taskClarity.score = 14.6;
  assert.equal(validateEvaluation(raw).prompts.a.categories.taskClarity.score, 15);
});

test('calculateTotal sums the category scores in application code', () => {
  const v = validateEvaluation(rawEvaluation({ a: 1, b: 0 }));
  assert.equal(calculateTotal(v.prompts.a.categories), 100);
  assert.equal(calculateTotal(v.prompts.b.categories), 0);
});

test('a model-supplied total or winner is ignored', () => {
  const raw = rawEvaluation({ a: 0.2, b: 0.9 });
  raw.prompts.a.total = 100;
  raw.prompts.b.total = 1;
  raw.winner = 'a';
  const result = buildResult({ validated: validateEvaluation(raw), names, meta });
  assert.equal(result.winner, 'b');
  assert.ok(result.b.total > result.a.total);
});

test('decideWinner: higher total wins', () => {
  assert.equal(decideWinner(80, 79), 'a');
  assert.equal(decideWinner(41, 90), 'b');
});

test('decideWinner: equal totals are a tie', () => {
  assert.equal(decideWinner(65, 65), 'tie');
  assert.equal(decideWinner(0, 0), 'tie');
});

test('buildResult handles a tie with no winner name', () => {
  const result = buildResult({ validated: validateEvaluation(rawEvaluation({ a: 0.5, b: 0.5 })), names, meta });
  assert.equal(result.winner, 'tie');
  assert.equal(result.winnerName, null);
  assert.equal(result.margin, 0);
  assert.match(result.headline, /tie/i);
});

test('buildResult names the winner, computes margin and personalizes rationale', () => {
  const result = buildResult({ validated: validateEvaluation(rawEvaluation({ a: 0.9, b: 0.4 })), names, meta });
  assert.equal(result.winner, 'a');
  assert.equal(result.winnerName, 'Ada');
  assert.equal(result.margin, result.a.total - result.b.total);
  assert.match(result.winnerRationale, /Ada gave more context than Grace/);
  assert.equal(result.evaluation.promptsTestedAgainstModel, false);
});
