'use strict';

const { EvaluationError } = require('./errors');

/**
 * The rubric. This is the single source of truth: the live evaluator prompt,
 * the demonstration scorer, validation and the UI all derive from it.
 */
const CATEGORIES = Object.freeze([
  { id: 'taskClarity', label: 'Task clarity', max: 20, question: 'Is the requested task clear and specific?' },
  { id: 'relevantContext', label: 'Relevant context', max: 20, question: 'Does the prompt provide the background needed for the challenge?' },
  { id: 'desiredOutput', label: 'Desired output', max: 15, question: 'Does it specify a useful format, structure, or deliverable when appropriate?' },
  { id: 'constraints', label: 'Constraints and boundaries', max: 15, question: 'Does it include relevant limits, requirements, or safeguards?' },
  { id: 'audiencePurpose', label: 'Audience and purpose', max: 15, question: 'Does it explain who the output is for and why it is needed?' },
  { id: 'completeness', label: 'Practical completeness', max: 15, question: 'Does it provide enough direction to produce a useful first response without unnecessary complexity?' }
]);

const MAX_TOTAL = CATEGORIES.reduce((sum, c) => sum + c.max, 0); // 100
const SIDES = ['a', 'b'];

const TEXT_LIMITS = { reason: 700, strength: 400, improvement: 700, revisedPrompt: 6000, rationale: 1500 };

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function cleanText(value, max) {
  if (typeof value !== 'string') return null;
  // eslint-disable-next-line no-control-regex
  const text = value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim();
  if (!text) return null;
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

/**
 * Validates the structured data returned by an evaluator (live or demo).
 * Nothing is clamped or silently repaired: a score outside its range, a
 * missing category or a missing text field makes the whole response invalid.
 * Returns a normalized object; totals/winner are NOT trusted from the input.
 */
function validateEvaluation(raw) {
  const problems = [];
  if (!isObject(raw)) {
    throw new EvaluationError('invalid_response', 'The evaluator did not return a JSON object.');
  }
  const prompts = isObject(raw.prompts) ? raw.prompts : null;
  if (!prompts) problems.push('"prompts" object is missing');

  const normalized = { prompts: {}, winnerRationale: null };

  for (const side of SIDES) {
    const entry = prompts && isObject(prompts[side]) ? prompts[side] : null;
    if (!entry) {
      problems.push(`prompts.${side} is missing`);
      continue;
    }
    const categories = {};
    const scores = isObject(entry.scores) ? entry.scores : null;
    if (!scores) problems.push(`prompts.${side}.scores is missing`);

    for (const cat of CATEGORIES) {
      const item = scores && isObject(scores[cat.id]) ? scores[cat.id] : null;
      if (!item) {
        if (scores) problems.push(`prompts.${side}.scores.${cat.id} is missing`);
        continue;
      }
      const score = item.score;
      if (typeof score !== 'number' || !Number.isFinite(score)) {
        problems.push(`prompts.${side}.scores.${cat.id}.score must be a number`);
        continue;
      }
      if (score < 0 || score > cat.max) {
        problems.push(`prompts.${side}.scores.${cat.id}.score ${score} is outside 0-${cat.max}`);
        continue;
      }
      const reason = cleanText(item.reason, TEXT_LIMITS.reason);
      if (!reason) {
        problems.push(`prompts.${side}.scores.${cat.id}.reason is missing`);
        continue;
      }
      categories[cat.id] = { score: Math.round(score), reason };
    }

    let strengths = [];
    if (!Array.isArray(entry.strengths)) {
      problems.push(`prompts.${side}.strengths must be an array`);
    } else {
      strengths = entry.strengths
        .map((s) => cleanText(s, TEXT_LIMITS.strength))
        .filter(Boolean)
        .slice(0, 5);
      if (strengths.length === 0) problems.push(`prompts.${side}.strengths is empty`);
    }

    const improvement = cleanText(entry.improvement, TEXT_LIMITS.improvement);
    if (!improvement) problems.push(`prompts.${side}.improvement is missing`);
    const revisedPrompt = cleanText(entry.revisedPrompt, TEXT_LIMITS.revisedPrompt);
    if (!revisedPrompt) problems.push(`prompts.${side}.revisedPrompt is missing`);

    normalized.prompts[side] = { categories, strengths, improvement, revisedPrompt };
  }

  normalized.winnerRationale = cleanText(raw.winnerRationale, TEXT_LIMITS.rationale);
  if (!normalized.winnerRationale) problems.push('winnerRationale is missing');

  if (problems.length) {
    throw new EvaluationError(
      'invalid_response',
      `The evaluator response did not match the required format (${problems.slice(0, 3).join('; ')}${problems.length > 3 ? '; …' : ''}).`,
      { details: { problems: problems.slice(0, 20) } }
    );
  }
  return normalized;
}

/** Sum of category scores - always computed here, never taken from a model. */
function calculateTotal(categoryScores) {
  return CATEGORIES.reduce((sum, cat) => {
    const entry = categoryScores[cat.id];
    const score = typeof entry === 'number' ? entry : entry && entry.score;
    return sum + (Number.isFinite(score) ? score : 0);
  }, 0);
}

/** Higher total wins; equal totals are a tie. */
function decideWinner(totalA, totalB) {
  if (totalA > totalB) return 'a';
  if (totalB > totalA) return 'b';
  return 'tie';
}

function personalize(text, names) {
  return String(text)
    .replace(/\bPrompt A\b/g, () => names.a)
    .replace(/\bPrompt B\b/g, () => names.b);
}

function buildScorecard(side, name, validated) {
  const categories = CATEGORIES.map((cat) => ({
    id: cat.id,
    label: cat.label,
    max: cat.max,
    score: validated.categories[cat.id].score,
    reason: validated.categories[cat.id].reason
  }));
  return {
    side,
    name,
    total: calculateTotal(validated.categories),
    max: MAX_TOTAL,
    categories,
    strengths: validated.strengths,
    improvement: validated.improvement,
    revisedPrompt: validated.revisedPrompt
  };
}

/**
 * Turns a validated evaluation into the result shown to the facilitator.
 * Totals, margin and winner are calculated here in application code.
 */
function buildResult({ validated, names, meta = {} }) {
  const a = buildScorecard('a', names.a, validated.prompts.a);
  const b = buildScorecard('b', names.b, validated.prompts.b);
  const winner = decideWinner(a.total, b.total);
  const winnerName = winner === 'a' ? names.a : winner === 'b' ? names.b : null;

  let rationale = personalize(validated.winnerRationale, names);
  const margin = Math.abs(a.total - b.total);
  const headline =
    winner === 'tie'
      ? `It's a tie: both prompts scored ${a.total}/${MAX_TOTAL}.`
      : `${winnerName} wins ${Math.max(a.total, b.total)}–${Math.min(a.total, b.total)} (margin ${margin}).`;

  return {
    winner,
    winnerName,
    margin,
    headline,
    winnerRationale: rationale,
    a,
    b,
    evaluation: {
      mode: meta.mode,
      aiGenerated: Boolean(meta.aiGenerated),
      label: meta.label,
      provider: meta.provider || null,
      model: meta.model || null,
      generatedAt: meta.generatedAt || new Date().toISOString(),
      // Honest disclosure: prompts are judged against a rubric, not executed.
      promptsTestedAgainstModel: false
    }
  };
}

module.exports = {
  CATEGORIES,
  MAX_TOTAL,
  SIDES,
  validateEvaluation,
  calculateTotal,
  decideWinner,
  buildResult,
  personalize
};
