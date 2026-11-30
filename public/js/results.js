// Builds the results screen. All participant-supplied text goes through textContent.

import { el, copyText, toast } from './util.js';
import { fighterSVG, FIGHTERS } from './fighters.js';

function avatar(side, pose) {
  const wrap = el('div', { class: `result-avatar ${pose}`, 'aria-hidden': 'true' });
  wrap.innerHTML = `<div class="fighter ${FIGHTERS[side].variant} static">${fighterSVG(FIGHTERS[side].variant, { bust: true })}</div>`;
  return wrap;
}

function outcomeFor(result, side) {
  if (result.winner === 'tie') return { badge: 'TIE', cls: 'tie' };
  return result.winner === side ? { badge: 'WINNER', cls: 'win' } : { badge: 'RUNNER-UP', cls: 'lose' };
}

function categoryRow(cat) {
  const ratio = cat.max ? cat.score / cat.max : 0;
  const bar = el('div', { class: 'meter', role: 'meter', 'aria-valuemin': '0', 'aria-valuemax': String(cat.max), 'aria-valuenow': String(cat.score), 'aria-label': `${cat.label}: ${cat.score} out of ${cat.max}` }, [
    el('div', { class: 'meter-fill' })
  ]);
  bar.firstChild.style.width = `${Math.round(ratio * 100)}%`;
  return el('li', { class: 'cat-row' }, [
    el('div', { class: 'cat-head' }, [
      el('span', { class: 'cat-label', text: cat.label }),
      el('span', { class: 'cat-score', text: `${cat.score} / ${cat.max}` })
    ]),
    bar,
    el('p', { class: 'cat-reason', text: cat.reason })
  ]);
}

function scorecard(card, outcome, hooks) {
  const revised = el('pre', { class: 'revised', tabindex: '0', 'aria-label': `Suggested revised prompt for ${card.name}`, text: card.revisedPrompt });
  return el('article', { class: `scorecard side-${card.side} ${outcome.cls}`, 'aria-labelledby': `sc-${card.side}` }, [
    el('header', { class: 'sc-head' }, [
      avatar(card.side, outcome.cls),
      el('div', { class: 'sc-id' }, [
        el('span', { class: `outcome-badge ${outcome.cls}`, text: outcome.badge }),
        el('h3', { id: `sc-${card.side}`, text: card.name })
      ]),
      el('div', { class: 'sc-total', 'aria-label': `Total score ${card.total} out of ${card.max}` }, [
        el('span', { class: 'sc-total-num', text: String(card.total) }),
        el('span', { class: 'sc-total-max', text: `/ ${card.max}` })
      ])
    ]),
    el('h4', { text: 'Score breakdown' }),
    el('ul', { class: 'cat-list' }, card.categories.map(categoryRow)),
    el('h4', { class: 'good', text: 'What went well' }),
    el('ul', { class: 'bullets' }, card.strengths.map((s) => el('li', { text: s }))),
    el('h4', { class: 'improve', text: 'Most useful improvement' }),
    el('p', { class: 'improve-text', text: card.improvement }),
    el('h4', { text: 'Suggested revised prompt' }),
    el('p', {
      class: 'fine-print',
      text: hooks.aiGenerated
        ? 'A suggestion to try: it has not been tested against an AI model.'
        : 'Template-based suggestion (not tested with an AI). Fill in the [bracketed] parts with real details.'
    }),
    revised,
    el('div', { class: 'btn-row' }, [
      el('button', { type: 'button', class: 'btn', text: 'Copy revised prompt', onclick: async () => toast((await copyText(card.revisedPrompt)) ? 'Revised prompt copied' : 'Copy failed: select the text and copy manually') }),
      el('button', { type: 'button', class: 'btn', text: 'Use in rematch', onclick: () => hooks.useRevision(card.side) })
    ])
  ]);
}

/**
 * @param {HTMLElement} root
 * @param {object} result
 * @param {{prompts: {a:string,b:string}, showPrompts: boolean, onToggleReveal: Function, onRematch: Function, onNew: Function, useRevision: Function}} ctx
 */
export function renderResults(root, result, ctx) {
  root.replaceChildren();
  const isTie = result.winner === 'tie';
  const { evaluation } = result;

  const bannerTitle = isTie ? "IT'S A TIE!" : `${result.winnerName} WINS!`;
  const banner = el('div', { class: `winner-banner ${isTie ? 'tie' : 'win'}` }, [
    el('p', { class: 'eyebrow', text: result.title || 'Battle result' }),
    el('h2', { class: 'winner-title', text: bannerTitle }),
    el('p', { class: 'winner-sub', text: result.headline }),
    el('p', { class: `mode-badge ${evaluation.aiGenerated ? 'ai' : 'demo'}`, text: evaluation.label })
  ]);

  const scoreboard = el('div', { class: 'scoreboard', 'aria-label': 'Final scores' }, [
    el('div', { class: `score-big side-a ${outcomeFor(result, 'a').cls}` }, [
      el('span', { class: 'score-name', text: result.a.name }),
      el('span', { class: 'score-num', text: String(result.a.total) }),
      el('span', { class: 'score-of', text: 'out of 100' }),
      el('span', { class: `outcome-badge ${outcomeFor(result, 'a').cls}`, text: outcomeFor(result, 'a').badge })
    ]),
    el('div', { class: 'score-vs', text: 'VS' }),
    el('div', { class: `score-big side-b ${outcomeFor(result, 'b').cls}` }, [
      el('span', { class: 'score-name', text: result.b.name }),
      el('span', { class: 'score-num', text: String(result.b.total) }),
      el('span', { class: 'score-of', text: 'out of 100' }),
      el('span', { class: `outcome-badge ${outcomeFor(result, 'b').cls}`, text: outcomeFor(result, 'b').badge })
    ])
  ]);

  const why = el('section', { class: 'panel why', 'aria-labelledby': 'why-h' }, [
    el('h3', { id: 'why-h', text: isTie ? 'Why it is a tie' : `Why ${result.winnerName} won` }),
    el('p', { class: 'why-text', text: result.winnerRationale }),
    !evaluation.aiGenerated &&
      el('p', { class: 'fine-print', text: 'These are demonstration scores from fixed rules. They are not an AI evaluation. Configure a provider for live AI feedback (see README).' })
  ]);

  const hooks = { useRevision: ctx.useRevision, aiGenerated: evaluation.aiGenerated };
  const cards = el('div', { class: 'scorecards' }, [
    scorecard(result.a, outcomeFor(result, 'a'), hooks),
    scorecard(result.b, outcomeFor(result, 'b'), hooks)
  ]);

  const promptSection = el('section', { class: 'panel submitted', 'aria-labelledby': 'sub-h' }, [
    el('div', { class: 'sub-head' }, [
      el('h3', { id: 'sub-h', text: 'Submitted prompts' }),
      el('button', { type: 'button', class: 'btn', 'aria-pressed': String(ctx.showPrompts), text: ctx.showPrompts ? 'Hide prompts' : 'Reveal prompts', onclick: ctx.onToggleReveal })
    ]),
    ctx.showPrompts
      ? el('div', { class: 'sub-grid' }, [
          el('div', {}, [el('h4', { text: result.a.name }), el('pre', { class: 'revised', tabindex: '0', text: ctx.prompts.a })]),
          el('div', {}, [el('h4', { text: result.b.name }), el('pre', { class: 'revised', tabindex: '0', text: ctx.prompts.b })])
        ])
      : el('p', { class: 'fine-print', text: 'Prompts are hidden. Reveal them when you are ready to discuss.' })
  ]);

  const actions = el('div', { class: 'result-actions' }, [
    el('button', { type: 'button', class: 'btn btn-primary btn-big', text: 'Rematch (same challenge)', onclick: ctx.onRematch }),
    el('button', { type: 'button', class: 'btn btn-big', text: 'New battle', onclick: ctx.onNew }),
    el('button', {
      type: 'button',
      class: 'btn btn-big',
      text: 'Copy results as text',
      onclick: async () => toast((await copyText(result.plainText)) ? 'Results copied to clipboard' : 'Copy failed: your browser blocked clipboard access')
    })
  ]);

  root.append(banner, scoreboard, why, cards, promptSection, actions);
  return banner;
}
