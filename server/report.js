'use strict';

/** Plain-text version of a result, used by the "Copy results" button. */
function buildReport(result) {
  const lines = [];
  const rule = '='.repeat(60);
  const thin = '-'.repeat(60);

  lines.push(rule);
  lines.push(`PROMPT BATTLE ARENA${result.title ? ` - ${result.title}` : ''}`);
  lines.push(rule);
  lines.push(result.evaluation.label);
  if (!result.evaluation.aiGenerated) {
    lines.push('Note: these scores come from fixed demonstration rules, not from an AI model.');
  }
  lines.push('');
  lines.push('CHALLENGE');
  lines.push(result.challenge);
  if (result.task) {
    lines.push('');
    lines.push('TASK');
    lines.push(result.task);
  }
  lines.push('');
  lines.push(thin);
  lines.push(`RESULT: ${result.headline}`);
  lines.push(`${result.a.name}: ${result.a.total}/${result.a.max}   |   ${result.b.name}: ${result.b.total}/${result.b.max}`);
  lines.push('');
  lines.push('WHY');
  lines.push(result.winnerRationale);

  for (const card of [result.a, result.b]) {
    lines.push('');
    lines.push(thin);
    lines.push(`${card.name.toUpperCase()} - ${card.total}/${card.max}`);
    lines.push(thin);
    for (const c of card.categories) {
      lines.push(`* ${c.label}: ${c.score}/${c.max} - ${c.reason}`);
    }
    lines.push('');
    lines.push('What went well:');
    for (const s of card.strengths) lines.push(`  + ${s}`);
    lines.push('');
    lines.push('Most useful improvement:');
    lines.push(`  ${card.improvement}`);
    lines.push('');
    lines.push('Suggested revised prompt (not tested against an AI model):');
    lines.push(card.revisedPrompt);
  }
  lines.push('');
  return lines.join('\n');
}

module.exports = { buildReport };
