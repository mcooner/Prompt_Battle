// Application controller: wires the screens together. Scoring happens on the server;
// this file only collects input, shows progress, and displays what the server returns.

import { getConfig, getChallenges, evaluate } from './api.js';
import { fighterSVG, FIGHTERS } from './fighters.js';
import { Arena } from './battle.js';
import { renderResults } from './results.js';
import { CountdownTimer, formatClock } from './timer.js';
import { sound } from './sound.js';
import { $, el, toast } from './util.js';

const DEFAULT_NAMES = { a: 'Team Neon', b: 'Team Solar' };
const DEFAULT_LIMITS = { challengeMin: 10, promptMin: 10, promptMax: 4000 };

const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

const state = {
  config: null,
  limits: DEFAULT_LIMITS,
  challenges: [],
  selectedSample: null,
  titleTouched: false,
  screen: 'setup',
  setup: null,
  prompts: { a: '', b: '' },
  hidden: false,
  showPromptsInResults: true,
  result: null,
  payload: null,
  reduceMotion: motionQuery.matches,
  run: 0,
  abort: null
};

const arena = new Arena();
const SCREENS = ['setup', 'prompts', 'battle', 'results'];

const timer = new CountdownTimer({
  onTick: (ms) => { $('#timer-display').textContent = formatClock(ms); },
  onDone: () => {
    $('#timer-msg').textContent = "TIME'S UP! Pens down.";
    $('#timer-display').classList.add('done');
    sound.play('alarm');
    toast("Time's up!");
  },
  onState: (s) => {
    const label = { idle: 'Start timer', running: 'Pause timer', paused: 'Resume timer', done: 'Restart timer' }[s];
    $('#btn-timer-toggle').textContent = label;
    $('#timer-display').classList.toggle('running', s === 'running');
    if (s !== 'done') $('#timer-display').classList.remove('done');
    if (s === 'idle') $('#timer-msg').textContent = '';
    if (s === 'paused') $('#timer-msg').textContent = 'Paused';
    if (s === 'running') $('#timer-msg').textContent = 'Write your prompts!';
  }
});

/* ---------- screens ---------- */

function showScreen(name) {
  state.screen = name;
  for (const s of SCREENS) $(`#screen-${s}`).hidden = s !== name;
  window.scrollTo({ top: 0 });
  const heading = $(`#screen-${name} h1`);
  if (heading) heading.focus({ preventScroll: true });
}

function applyMotion() {
  document.body.classList.toggle('reduce-motion', state.reduceMotion);
  const btn = $('#btn-motion');
  btn.textContent = `Reduce motion: ${state.reduceMotion ? 'ON' : 'OFF'}`;
  btn.setAttribute('aria-pressed', String(state.reduceMotion));
}

function applySound() {
  const btn = $('#btn-sound');
  btn.textContent = `Sound: ${sound.enabled ? 'ON' : 'OFF'}`;
  btn.setAttribute('aria-pressed', String(sound.enabled));
}

/* ---------- setup ---------- */

function renderSamples() {
  const list = $('#sample-list');
  list.replaceChildren();
  if (!state.challenges.length) {
    list.append(el('p', { class: 'fine-print', text: 'Sample challenges could not be loaded. You can still type your own challenge below.' }));
    return;
  }
  for (const sample of state.challenges) {
    list.append(el('button', {
      type: 'button',
      class: 'sample-card',
      'data-id': sample.id,
      'aria-pressed': String(state.selectedSample === sample.id),
      text: sample.title,
      onclick: () => selectSample(sample)
    }));
  }
}

function selectSample(sample) {
  state.selectedSample = sample.id;
  $('#f-challenge').value = sample.challenge;
  $('#f-task').value = sample.task;
  if (!state.titleTouched) $('#f-title').value = sample.title;
  $('#challenge-error').hidden = true;
  for (const btn of document.querySelectorAll('.sample-card')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.id === sample.id));
  }
}

function applyConfig() {
  const live = state.config.live;
  const radio = $('#mode-live');
  const note = $('#live-note');
  radio.disabled = !live.available;
  if (live.available) {
    note.textContent = `Ready: ${live.provider} / ${live.model}. Both prompts are sent to this provider for scoring.`;
    radio.checked = true;
  } else {
    const what = live.problem || `Missing: ${live.missing.join(', ')}.`;
    note.textContent = `Not configured. ${what} See the README, or use Demonstration mode.`;
    $('#mode-demo').checked = true;
  }
}

function readSetup() {
  return {
    title: $('#f-title').value.trim(),
    challenge: $('#f-challenge').value.trim(),
    task: $('#f-task').value.trim(),
    names: {
      a: $('#f-name-a').value.trim() || DEFAULT_NAMES.a,
      b: $('#f-name-b').value.trim() || DEFAULT_NAMES.b
    },
    mode: document.querySelector('input[name="mode"]:checked').value,
    timerMin: Math.max(0, Math.min(60, Number.parseInt($('#f-timer').value, 10) || 0)),
    skipAnimation: $('#f-skip-anim').checked
  };
}

function goToPrompts() {
  const setup = readSetup();
  const err = $('#challenge-error');
  if (setup.challenge.length < state.limits.challengeMin) {
    err.textContent = `Enter or pick a challenge (at least ${state.limits.challengeMin} characters) so both competitors have the same task.`;
    err.hidden = false;
    $('#f-challenge').focus();
    return;
  }
  err.hidden = true;
  state.setup = setup;
  enterPrompts();
}

/* ---------- prompts ---------- */

function enterPrompts() {
  const { setup } = state;
  $('#p-title').textContent = setup.title || 'Write your prompts';
  $('#p-challenge').textContent = setup.challenge;
  $('#p-task').textContent = setup.task;
  $('#p-task').hidden = !setup.task;
  $('#p-task-eyebrow').hidden = !setup.task;

  for (const side of ['a', 'b']) {
    $(`#comp-name-${side}`).textContent = setup.names[side];
    $(`#label-${side}`).textContent = `Prompt for ${setup.names[side]}`;
    $(`#avatar-${side}`).innerHTML = `<div class="fighter ${FIGHTERS[side].variant} static">${fighterSVG(FIGHTERS[side].variant, { bust: true })}</div>`;
    $(`#prompt-${side}`).value = state.prompts[side];
  }

  const useTimer = setup.timerMin > 0;
  $('#timer-bar').hidden = !useTimer;
  timer.configure(useTimer ? setup.timerMin * 60 : 0);
  $('#timer-msg').textContent = '';
  $('#timer-display').classList.remove('done');

  applyHidden();
  updatePromptUI();
  showScreen('prompts');
}

function promptLength(side) {
  return $(`#prompt-${side}`).value.trim().length;
}

function missingItems() {
  const missing = [];
  const { challengeMin, promptMin, promptMax } = state.limits;
  if (!state.setup || state.setup.challenge.length < challengeMin) missing.push('a challenge');
  for (const side of ['a', 'b']) {
    const name = state.setup.names[side];
    if ($(`#prompt-${side}`).value.length > promptMax) missing.push(`a shorter prompt from ${name} (max ${promptMax.toLocaleString()} characters)`);
    else if (promptLength(side) < promptMin) missing.push(`a prompt from ${name} (${promptMin}+ characters)`);
  }
  return missing;
}

function updatePromptUI() {
  const { promptMin, promptMax } = state.limits;
  for (const side of ['a', 'b']) {
    const raw = $(`#prompt-${side}`).value;
    state.prompts[side] = raw;
    const over = raw.length > promptMax;
    const count = $(`#count-${side}`);
    count.textContent = over
      ? `${raw.length.toLocaleString()} / ${promptMax.toLocaleString()} characters: TOO LONG, trim ${(raw.length - promptMax).toLocaleString()} characters`
      : `${raw.length.toLocaleString()} / ${promptMax.toLocaleString()} characters`;
    count.classList.toggle('over', over);
    const ready = raw.trim().length >= promptMin && !over;
    const badge = $(`#ready-${side}`);
    badge.textContent = ready ? '✔ READY' : '… WAITING';
    badge.classList.toggle('ready', ready);
    $(`#comp-name-${side}`).closest('.competitor').classList.toggle('is-ready', ready);
  }
  const missing = missingItems();
  $('#btn-start').disabled = missing.length > 0;
  $('#start-hint').textContent = missing.length ? `Still needed: ${missing.join(' and ')}.` : 'Both prompts are ready. Fight!';
}

function applyHidden() {
  $('#fighters-row').classList.toggle('prompts-hidden', state.hidden);
  for (const side of ['a', 'b']) $(`#mask-${side}`).hidden = !state.hidden;
  const btn = $('#btn-hide');
  btn.textContent = state.hidden ? 'Reveal prompts' : 'Hide prompts';
  btn.setAttribute('aria-pressed', String(state.hidden));
}

/* ---------- battle ---------- */

function buildPayload() {
  const { setup } = state;
  return {
    mode: setup.mode,
    title: setup.title,
    challenge: setup.challenge,
    task: setup.task,
    names: setup.names,
    prompts: { a: state.prompts.a, b: state.prompts.b }
  };
}

function setStatus(text) {
  $('#battle-status').textContent = text;
}

function showBattleError(error) {
  setStatus('');
  $('#battle-controls').hidden = true;
  $('#battle-error-msg').textContent = error.message;
  $('#battle-error-code').textContent = `Error code: ${error.code}${error.retryable ? ' (usually fixed by retrying)' : ''}`;
  $('#btn-retry').textContent = error.retryable ? 'Retry evaluation' : 'Try again anyway';
  $('#battle-error').hidden = false;
  $('#btn-retry').focus();
}

async function startBattle() {
  if (missingItems().length) return;
  timer.pause();
  state.showPromptsInResults = !state.hidden; // keep prompts hidden on the results screen if the facilitator hid them
  state.payload = buildPayload();
  await runBattle(state.payload);
}

async function runBattle(payload) {
  const runId = ++state.run;
  const animated = !state.setup.skipAnimation && !state.reduceMotion;

  showScreen('battle');
  $('#battle-error').hidden = true;
  $('#battle-controls').hidden = !animated;
  $('#arena-wrap').classList.toggle('static-mode', !animated);
  arena.mount(payload.names);
  setStatus(payload.mode === 'live' ? 'Submitting both prompts to the AI evaluator…' : 'Scoring both prompts with demonstration rules…');

  const controller = new AbortController();
  state.abort = controller;
  let outcome = null;
  const evalPromise = evaluate(payload, controller.signal).then(
    (result) => { outcome = { ok: true, result }; return outcome; },
    (error) => { outcome = { ok: false, error }; return outcome; }
  );

  const slow1 = setTimeout(() => runBattleActive(runId) && setStatus('Still scoring. Longer prompts take a little more time…'), 12000);
  const slow2 = setTimeout(() => runBattleActive(runId) && setStatus('Still waiting for the evaluator. This stops with a clear error if it takes too long.'), 30000);

  if (animated) {
    await arena.intro();
    if (runBattleActive(runId)) setStatus('Judges are scoring both prompts against the same rubric…');
    await arena.spar(() => outcome !== null, () => outcome !== null && !outcome.ok);
  } else {
    setStatus('Judging in progress… the animation is skipped.');
  }

  const done = await evalPromise;
  clearTimeout(slow1);
  clearTimeout(slow2);
  if (!runBattleActive(runId)) return;

  if (!done.ok) {
    arena.cancel();
    if (done.error.code === 'cancelled') return;
    showBattleError(done.error);
    return;
  }

  state.result = done.result;
  if (animated && !arena.cancelled) {
    setStatus('The scores are in!');
    await arena.finisher(done.result);
  }
  if (!runBattleActive(runId)) return;
  showResults();
}

function runBattleActive(runId) {
  return state.run === runId && state.screen === 'battle';
}

function skipAnimationNow() {
  arena.cancel();
  arena.clearSay();
  $('#arena-wrap').classList.add('static-mode');
  $('#battle-controls').hidden = true;
  setStatus('Animation skipped. Waiting for the evaluation to finish…');
}

function cancelBattle() {
  state.run += 1; // invalidates any in-flight runBattle
  arena.cancel();
  if (state.abort) state.abort.abort();
}

/* ---------- results ---------- */

function showResults() {
  const result = state.result;
  renderResults($('#results-root'), result, {
    prompts: state.prompts,
    showPrompts: state.showPromptsInResults,
    onToggleReveal: () => {
      state.showPromptsInResults = !state.showPromptsInResults;
      showResults();
    },
    onRematch: rematch,
    onNew: newBattle,
    useRevision
  });
  showScreen('results');
}

function useRevision(side) {
  const card = state.result[side];
  state.prompts[side] = card.revisedPrompt;
  toast(`Revised prompt loaded for ${card.name}'s rematch`);
}

function rematch() {
  cancelBattle();
  state.result = null;
  state.hidden = false;
  enterPrompts();
  toast('Rematch! Same challenge. Revise your prompts and fight again.');
}

function newBattle() {
  cancelBattle();
  timer.reset();
  state.result = null;
  state.prompts = { a: '', b: '' };
  state.hidden = false;
  state.showPromptsInResults = true;
  state.selectedSample = null;
  state.titleTouched = false;
  $('#f-title').value = '';
  $('#f-challenge').value = '';
  $('#f-task').value = '';
  renderSamples();
  showScreen('setup');
}

function resetAll() {
  if (state.screen !== 'setup' && !window.confirm('Reset everything for a new group? This clears the challenge, names and prompts.')) return;
  cancelBattle();
  timer.configure(0);
  $('#f-name-a').value = DEFAULT_NAMES.a;
  $('#f-name-b').value = DEFAULT_NAMES.b;
  $('#f-timer').value = '0';
  $('#f-skip-anim').checked = false;
  if (state.config) applyConfig();
  newBattle();
  toast('Ready for the next group');
}

/* ---------- wiring ---------- */

function wire() {
  $('#f-title').addEventListener('input', () => { state.titleTouched = true; });
  $('#btn-to-prompts').addEventListener('click', goToPrompts);
  $('#btn-edit-setup').addEventListener('click', () => { timer.pause(); showScreen('setup'); });
  $('#btn-start').addEventListener('click', startBattle);
  $('#btn-hide').addEventListener('click', () => { state.hidden = !state.hidden; applyHidden(); });
  for (const side of ['a', 'b']) $(`#prompt-${side}`).addEventListener('input', updatePromptUI);

  $('#btn-timer-toggle').addEventListener('click', () => (timer.state === 'running' ? timer.pause() : timer.start()));
  $('#btn-timer-reset').addEventListener('click', () => timer.reset());

  $('#btn-skip-now').addEventListener('click', skipAnimationNow);
  $('#btn-retry').addEventListener('click', () => runBattle(state.payload));
  $('#btn-error-back').addEventListener('click', () => { cancelBattle(); enterPrompts(); });
  $('#btn-error-setup').addEventListener('click', () => { cancelBattle(); showScreen('setup'); });

  $('#btn-sound').addEventListener('click', () => { sound.setEnabled(!sound.enabled); applySound(); });
  $('#btn-motion').addEventListener('click', () => { state.reduceMotion = !state.reduceMotion; applyMotion(); });
  $('#btn-reset-all').addEventListener('click', resetAll);
  motionQuery.addEventListener('change', (e) => { state.reduceMotion = e.matches; applyMotion(); });
}

async function init() {
  wire();
  applyMotion();
  applySound();
  showScreen('setup');

  const [config, challenges] = await Promise.allSettled([getConfig(), getChallenges()]);
  if (challenges.status === 'fulfilled') state.challenges = challenges.value;
  renderSamples();

  if (config.status === 'fulfilled') {
    state.config = config.value;
    state.limits = { ...DEFAULT_LIMITS, ...config.value.limits };
    applyConfig();
  } else {
    $('#mode-live').disabled = true;
    $('#live-note').textContent = 'Could not reach the server. Demonstration mode will not work until the server is running.';
    toast('Could not load server configuration');
  }
}

init();
