'use strict';

const { EvaluationError } = require('./errors');
const { LIMITS } = require('./config');
const { validateEvaluation, buildResult } = require('./scoring');
const { evaluateDemo } = require('./demo');
const { buildEvaluationMessages } = require('./promptTemplates');
const { createProvider } = require('./providers');
const { buildReport } = require('./report');

// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g;

function clean(value) {
  return typeof value === 'string' ? value.replace(CONTROL_CHARS, '').replace(/\r\n/g, '\n').trim() : '';
}

/**
 * Validates and normalizes the request body. Throws EvaluationError('invalid_request').
 */
function validateInput(body, limits = LIMITS) {
  const problems = [];
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new EvaluationError('invalid_request', 'Request body must be a JSON object.');
  }

  const mode = body.mode === 'live' || body.mode === 'demo' ? body.mode : null;
  if (!mode) problems.push('mode must be "live" or "demo"');

  const title = clean(body.title);
  if (title.length > limits.titleMax) problems.push(`title is longer than ${limits.titleMax} characters`);

  const challenge = clean(body.challenge);
  if (challenge.length < limits.challengeMin) problems.push(`challenge is required (at least ${limits.challengeMin} characters)`);
  if (challenge.length > limits.challengeMax) problems.push(`challenge is longer than ${limits.challengeMax} characters`);

  const task = clean(body.task);
  if (task.length > limits.taskMax) problems.push(`task is longer than ${limits.taskMax} characters`);

  const names = { a: clean(body.names && body.names.a) || 'Player 1', b: clean(body.names && body.names.b) || 'Player 2' };
  for (const side of ['a', 'b']) {
    if (names[side].length > limits.nameMax) problems.push(`name for player ${side.toUpperCase()} is longer than ${limits.nameMax} characters`);
  }

  const prompts = { a: clean(body.prompts && body.prompts.a), b: clean(body.prompts && body.prompts.b) };
  for (const side of ['a', 'b']) {
    const label = side === 'a' ? 'first' : 'second';
    if (prompts[side].length < limits.promptMin) problems.push(`the ${label} prompt is required (at least ${limits.promptMin} characters)`);
    if (prompts[side].length > limits.promptMax) problems.push(`the ${label} prompt is longer than ${limits.promptMax} characters`);
  }

  if (problems.length) {
    throw new EvaluationError('invalid_request', `Please fix the request: ${problems.join('; ')}.`, { details: { problems } });
  }
  return { mode, title, challenge, task, names, prompts };
}

/** Extracts the JSON object from a model reply (tolerates code fences and stray text). */
function parseModelJson(text) {
  let t = String(text).trim();
  const fenced = t.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenced) t = fenced[1];
  if (!t.startsWith('{')) {
    const start = t.indexOf('{');
    const end = t.lastIndexOf('}');
    if (start !== -1 && end > start) t = t.slice(start, end + 1);
  }
  try {
    return JSON.parse(t);
  } catch (_) {
    throw new EvaluationError('invalid_response', 'The evaluator reply was not valid JSON. Please retry.');
  }
}

/** Rejects after `ms`, aborting the controller, even if the provider ignores the signal. */
function withTimeout(promiseFactory, ms) {
  const controller = new AbortController();
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new EvaluationError('timeout', `The AI provider did not answer within ${Math.round(ms / 1000)} seconds. Please retry.`));
    }, ms);
  });
  return Promise.race([promiseFactory(controller.signal), timeout]).finally(() => clearTimeout(timer));
}

/**
 * @param {object} config  from loadConfig()
 * @param {object} [deps]  { providerFactory, fetchImpl, now } for tests / future providers
 */
function createEvaluator(config, deps = {}) {
  const providerFactory = deps.providerFactory || ((cfg) => createProvider(cfg, deps.fetchImpl));

  async function evaluate(body) {
    const input = validateInput(body, config.limits || LIMITS);
    let validated;
    let meta;

    if (input.mode === 'demo') {
      validated = validateEvaluation(evaluateDemo(input));
      meta = { mode: 'demo', aiGenerated: false, label: 'DEMONSTRATION SCORES (rule-based, not AI-generated)' };
    } else {
      // Live mode never falls back to demo results; failures surface to the facilitator.
      const provider = providerFactory(config);
      const messages = buildEvaluationMessages(input);
      let text;
      try {
        text = await withTimeout((signal) => provider.complete({ ...messages, signal }), config.timeoutMs);
      } catch (err) {
        if (err instanceof EvaluationError) throw err;
        throw new EvaluationError('provider_error', 'The AI provider failed unexpectedly. Please retry.');
      }
      if (typeof text !== 'string') {
        throw new EvaluationError('invalid_response', 'The AI provider returned no text.');
      }
      validated = validateEvaluation(parseModelJson(text));
      meta = {
        mode: 'live',
        aiGenerated: true,
        label: `AI EVALUATION (${provider.name}: ${provider.model})`,
        provider: provider.name,
        model: provider.model
      };
    }

    const result = buildResult({ validated, names: input.names, meta });
    result.title = input.title;
    result.challenge = input.challenge;
    result.task = input.task;
    result.plainText = buildReport(result);
    return result;
  }

  return { evaluate };
}

module.exports = { createEvaluator, validateInput, parseModelJson, withTimeout };
