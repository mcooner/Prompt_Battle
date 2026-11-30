'use strict';

/**
 * Demonstration Mode: a transparent, deterministic, rule-based scorer.
 *
 * This is NOT an AI evaluation. It looks for simple, visible signals in the
 * text (action verbs, format words, constraint words, audience words, ...)
 * and awards points using fixed rules. The same input always produces the
 * same output, and every reason says which signals were (or were not) found.
 * Output has the same shape as a live evaluation and goes through the same
 * validation and total/winner calculation.
 */

const { CATEGORIES } = require('./scoring');

const STOP_WORDS = new Set(
  ('about above after again also because before being between could does doing during each from have into make more most other ' +
    'should some such that their them then there these they this those through under until using very want were what when where ' +
    'which while with would your will need needs just like help please give provide include including based across within ' +
    'both each every many much only same than into onto over once here ours ourselves been being having').split(' ')
);

const ACTION_VERBS = [
  'summarize', 'summarise', 'draft', 'write', 'create', 'analyze', 'analyse', 'rewrite', 'plan', 'identify', 'list',
  'recommend', 'extract', 'compare', 'explain', 'outline', 'prepare', 'produce', 'generate', 'review', 'propose',
  'translate', 'condense', 'classify', 'categorize', 'evaluate', 'design', 'develop', 'suggest', 'convert', 'simplify'
];

const CONTEXT_MARKERS = [
  ['context/background', /\b(context|background|situation|scenario)\b/i],
  ['"we/our"', /\b(we|our|us)\b/i],
  ['team/project/company', /\b(team|project|company|department|organization|organisation|business|client|customers?)\b/i],
  ['timing', /\b(currently|currently|recent|recently|last (week|month|quarter)|this (week|month|quarter)|q[1-4]|deadline|launch|rollout)\b/i],
  ['reason', /\b(because|since|so that|due to|given that)\b/i],
  ['source material', /\b(transcript|notes|feedback|email|report|survey|data|document|attached|below|following|pasted)\b/i]
];

const FORMAT_MARKERS = [
  ['bullets', /\b(bullets?|bulleted)\b/i],
  ['table', /\btable\b/i],
  ['headings/sections', /\b(headings?|sections?|headers?)\b/i],
  ['numbered/steps', /\b(numbered|steps?|step-by-step)\b/i],
  ['list/checklist', /\b(list|checklist)\b/i],
  ['paragraphs/sentences', /\b(paragraphs?|sentences?)\b/i],
  ['format/structure/template', /\b(format|structure|structured|template|layout|outline)\b/i],
  ['subject line', /\bsubject line\b/i],
  ['summary/tl;dr', /\b(tl;?dr|executive summary|one-liner)\b/i],
  ['JSON/CSV', /\b(json|csv|markdown)\b/i]
];
const LENGTH_PATTERN = /\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s*(-|\s)?\s*(words?|bullets?|sentences?|paragraphs?|pages?|items?|steps?|minutes?|lines?)\b|\bone[- ]page\b|\bshort\b|\bbrief(ly)?\b|\bconcise\b/i;

const CONSTRAINT_MARKERS = [
  ['must/should', /\b(must|should|required|requirements?)\b/i],
  ['do not/avoid', /\b(do not|don't|dont|never|avoid|shouldn't|should not)\b/i],
  ['limit', /\b(limit|no more than|at most|maximum|max|under \d+|within \d+|up to \d+|fewer than|at least)\b/i],
  ['only/without', /\b(only|without|exclude|excluding)\b/i],
  ['accuracy safeguards', /\b(do not (invent|make up|assume|guess)|don't (invent|make up|assume|guess)|if (you are|you're)? ?(unsure|unclear|missing|not sure)|flag|verify|cite|quote|accurate)\b/i],
  ['tone/language', /\b(tone|plain (language|english)|jargon|formal|friendly|professional|nontechnical|non-technical)\b/i],
  ['ensure', /\b(ensure|make sure|be sure)\b/i]
];

const AUDIENCE_MARKERS = [
  ['audience', /\b(audience|reader|readers|recipient|recipients)\b/i],
  ['role audience', /\b(executives?|leadership|stakeholders?|sponsors?|c-suite|vp|director|managers?|customers?|employees?|staff|team members?|board)\b/i],
  ['"for the/my/our"', /\bfor (the|my|our|a|an|your) [a-z]+/i],
  ['non-technical', /\bnon-?technical\b/i],
  ['purpose/goal', /\b(purpose|goal|objective|aim)\b/i],
  ['so that/in order to', /\b(so that|so (they|we|i|the|it)|in order to|to help|to decide|to understand|to approve)\b/i],
  ['how it will be used', /\b(will be (used|read|shared|sent|presented)|to be (sent|shared|presented)|will (read|use|review))\b/i]
];

const STRENGTH_TEXT = {
  taskClarity: 'The task is stated with a clear action that matches the challenge.',
  relevantContext: 'It gives the AI background and situational details to work from.',
  desiredOutput: 'It says what shape the answer should take (format, structure or length).',
  constraints: 'It sets useful boundaries or safeguards for the response.',
  audiencePurpose: 'It tells the AI who the output is for and why it is needed.',
  completeness: 'It is well sized: enough direction for a useful first response without clutter.'
};

const IMPROVEMENT_TEXT = {
  taskClarity: 'Lead with a specific action verb and name the exact deliverable, using the key terms from the challenge.',
  relevantContext: 'Add the background the AI cannot guess: the situation, key facts, source material and what has already happened.',
  desiredOutput: 'Say exactly how the answer should look: for example, a short summary plus a bulleted list or table, with a length limit.',
  constraints: 'Add boundaries: length limits, tone, what to avoid, and a rule such as "do not invent details; flag anything missing".',
  audiencePurpose: 'State who will read the result and what they will do with it, so the AI can pitch the content and tone correctly.',
  completeness: 'Cover the basics (task, context, format, limits, audience) in a few focused sentences, without padding.'
};

const REVISION_LINES = {
  relevantContext: (ctx) => `Context: [Describe the situation, source material and key facts the AI needs. Challenge hint: ${ctx.snippet}]`,
  desiredOutput: () => 'Output format: [For example, a 3-sentence summary followed by a bulleted list, under 200 words.]',
  constraints: () => 'Constraints: Use only the information I provide; do not invent details, and flag anything that is missing or unclear. [Add tone, length or topics to avoid.]',
  audiencePurpose: () => 'Audience and purpose: [Who will read this, and what should they do or decide afterwards?]'
};

const words = (text) => String(text).toLowerCase().match(/[a-z0-9']+/g) || [];
const stem = (w) => (w.length > 5 ? w.slice(0, 5) : w);
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const pct = (score, max) => score / max;

function keywordStems(text) {
  const seen = new Set();
  for (const w of words(text)) {
    if (w.length > 4 && !STOP_WORDS.has(w) && !/^\d+$/.test(w)) seen.add(stem(w));
  }
  return [...seen];
}

function hits(text, markers) {
  return markers.filter(([, re]) => re.test(text)).map(([label]) => label);
}

const list = (arr) => arr.join(', ');

function scoreTaskClarity(text, ctx) {
  const lower = words(text);
  const verb = ACTION_VERBS.find((v) => lower.includes(v));
  const promptStems = new Set(lower.map(stem));
  const matched = ctx.keywords.filter((k) => promptStems.has(k));
  const ratio = ctx.keywords.length ? matched.length / ctx.keywords.length : 0.35;
  const overlapPoints = Math.min(9, Math.round((ratio / 0.35) * 9));
  const wordCount = lower.length;

  let score = 0;
  score += verb ? 6 : 0;
  score += overlapPoints;
  score += wordCount >= 12 ? 3 : wordCount >= 6 ? 1 : 0;
  score += /[:\n]|[.!?]\s+\S/.test(text) ? 2 : 0;
  score = clamp(score, 0, 20);

  const reason =
    `Demo rule check: ${verb ? `found the action verb "${verb}"` : 'no clear action verb found'}; ` +
    `${matched.length} of ${ctx.keywords.length} key terms from the challenge appear in the prompt.`;
  return { score, reason };
}

function scoreContext(text) {
  const found = hits(text, CONTEXT_MARKERS);
  const numbers = (text.match(/\b\d[\d,.:%]*\b/g) || []).length;
  const properNouns = (text.match(/(?<![.!?]\s)(?<!^)\b[A-Z][a-z]{2,}\b/g) || []).length;
  const wordCount = words(text).length;
  const score = clamp(
    Math.round(Math.min(10, found.length * 2.5) + Math.min(4, numbers) + Math.min(3, properNouns) + Math.min(3, Math.floor(wordCount / 12))),
    0,
    20
  );
  const reason =
    `Demo rule check: ${found.length ? `context signals found (${list(found)})` : 'no background or situation signals found'}; ` +
    `${numbers} specific number(s)/date(s) and ${properNouns} named item(s) detected.`;
  return { score, reason };
}

function scoreOutput(text) {
  const found = hits(text, FORMAT_MARKERS);
  const hasLength = LENGTH_PATTERN.test(text);
  const score = clamp(Math.min(12, found.length * 4) + (hasLength ? 3 : 0), 0, 15);
  const reason =
    `Demo rule check: ${found.length ? `format cues found (${list(found)})` : 'no format or structure cues found'}; ` +
    `${hasLength ? 'a length or size limit is mentioned' : 'no length guidance found'}.`;
  return { score, reason };
}

function scoreConstraints(text) {
  const found = hits(text, CONSTRAINT_MARKERS);
  const score = clamp(Math.round(found.length * 3.5), 0, 15);
  const reason = `Demo rule check: ${found.length ? `constraint signals found (${list(found)})` : 'no limits, requirements or safeguards found'}.`;
  return { score, reason };
}

function scoreAudience(text) {
  const found = hits(text, AUDIENCE_MARKERS);
  const score = clamp(found.length * 3, 0, 15);
  const reason = `Demo rule check: ${found.length ? `audience/purpose signals found (${list(found)})` : 'no audience or purpose signals found'}.`;
  return { score, reason };
}

function scoreCompleteness(text, others) {
  const covered = others.filter((o) => pct(o.score, o.max) >= 0.5).length;
  const wordCount = words(text).length;
  let sizePoints = 0;
  let sizeNote = '';
  if (wordCount >= 25 && wordCount <= 250) { sizePoints = 5; sizeNote = `${wordCount} words is a focused size`; }
  else if ((wordCount >= 12 && wordCount < 25) || (wordCount > 250 && wordCount <= 400)) { sizePoints = 2; sizeNote = `${wordCount} words is a little ${wordCount < 25 ? 'thin' : 'long'}`; }
  else if (wordCount > 400) { sizePoints = -3; sizeNote = `${wordCount} words risks unnecessary complexity`; }
  else { sizeNote = `${wordCount} words is too brief to guide a useful answer`; }
  const score = clamp(covered * 2 + sizePoints, 0, 15);
  const reason = `Demo rule check: ${covered} of 5 other categories are reasonably covered; ${sizeNote}.`;
  return { score, reason };
}

function scorePrompt(text, ctx) {
  const taskClarity = scoreTaskClarity(text, ctx);
  const relevantContext = scoreContext(text);
  const desiredOutput = scoreOutput(text);
  const constraints = scoreConstraints(text);
  const audiencePurpose = scoreAudience(text);
  const byId = { taskClarity, relevantContext, desiredOutput, constraints, audiencePurpose };
  const others = CATEGORIES.filter((c) => c.id !== 'completeness').map((c) => ({ ...byId[c.id], max: c.max }));
  byId.completeness = scoreCompleteness(text, others);
  return byId;
}

function buildFeedback(text, scores, ctx) {
  const ranked = CATEGORIES.map((c) => ({ ...c, ratio: pct(scores[c.id].score, c.max) })).sort((x, y) => y.ratio - x.ratio);
  const strengths = ranked.filter((c) => c.ratio >= 0.5).slice(0, 3).map((c) => STRENGTH_TEXT[c.id]);
  if (strengths.length === 0) strengths.push('You have a starting point to build on: every strong prompt begins with a rough draft like this one.');

  const weakest = ranked[ranked.length - 1];
  const improvement = `${weakest.label} (${scores[weakest.id].score}/${weakest.max}): ${IMPROVEMENT_TEXT[weakest.id]}`;

  const lines = ranked
    .filter((c) => c.ratio < 0.5 && REVISION_LINES[c.id])
    .reverse()
    .slice(0, 3)
    .map((c) => REVISION_LINES[c.id](ctx));
  let revised = text.trim();
  if (scores.taskClarity.score < 10) {
    revised = `Task: [State exactly what you want the AI to produce. Task hint: ${ctx.taskSnippet}]\n\n${revised}`;
  }
  revised = lines.length ? `${revised}\n\n${lines.join('\n')}` : revised;
  if (revised === text.trim()) {
    revised += '\n\nBefore sending, double-check that it names the deliverable, the audience, the format and any limits.';
  }
  return { strengths, improvement, revisedPrompt: revised };
}

function snippet(text, max) {
  const t = String(text).replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

function buildRationale(totals, scoresA, scoresB) {
  const [ta, tb] = totals;
  if (ta === tb) {
    return `Demonstration scoring found Prompt A and Prompt B equally strong (${ta}/100 each) on the fixed rule checks. Compare the category reasons to see where each prompt could still grow.`;
  }
  const leader = ta > tb ? 'A' : 'B';
  const lead = leader === 'A' ? scoresA : scoresB;
  const trail = leader === 'A' ? scoresB : scoresA;
  const diffs = CATEGORIES.map((c) => ({ label: c.label, d: lead[c.id].score - trail[c.id].score }))
    .filter((x) => x.d > 0)
    .sort((x, y) => y.d - x.d)
    .slice(0, 2);
  const where = diffs.length ? diffs.map((x) => `${x.label} (+${x.d})`).join(' and ') : 'a small edge across several categories';
  return `Demonstration scoring (fixed rules, not an AI judgment): Prompt ${leader} pulled ahead mainly through ${where}. The difference comes from signals actually present in its text, not from its length alone.`;
}

/**
 * @param {{title?: string, challenge: string, task?: string, prompts: {a: string, b: string}}} input
 * @returns raw evaluation object (same shape a live provider must return)
 */
function evaluateDemo(input) {
  const source = `${input.title || ''} ${input.challenge} ${input.task || ''}`;
  const ctx = {
    keywords: keywordStems(source),
    snippet: snippet(input.challenge, 90),
    taskSnippet: snippet(input.task || input.challenge, 90)
  };

  const out = { prompts: {}, winnerRationale: '' };
  const scored = {};
  const totals = [];
  for (const side of ['a', 'b']) {
    const text = input.prompts[side];
    const scores = scorePrompt(text, ctx);
    scored[side] = scores;
    totals.push(CATEGORIES.reduce((s, c) => s + scores[c.id].score, 0));
    const fb = buildFeedback(text, scores, ctx);
    out.prompts[side] = {
      scores: Object.fromEntries(CATEGORIES.map((c) => [c.id, { score: scores[c.id].score, reason: scores[c.id].reason }])),
      strengths: fb.strengths,
      improvement: fb.improvement,
      revisedPrompt: fb.revisedPrompt
    };
  }
  out.winnerRationale = buildRationale(totals, scored.a, scored.b);
  return out;
}

module.exports = { evaluateDemo };
