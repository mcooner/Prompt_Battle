// Original, synthesized sound effects (Web Audio). No audio files, nothing licensed.
// Muted by default; the facilitator must opt in with the Sound toggle.

let ctx = null;
let enabled = false;

function audio() {
  if (!ctx) {
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone({ freq, to = freq, dur = 0.12, type = 'square', gain = 0.06, delay = 0 }) {
  const c = audio();
  if (!c) return;
  const t0 = c.currentTime + delay;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), t0 + dur);
  g.gain.setValueAtTime(gain, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(c.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

const EFFECTS = {
  count: () => tone({ freq: 440, dur: 0.14 }),
  go: () => { tone({ freq: 660, dur: 0.12 }); tone({ freq: 990, dur: 0.22, delay: 0.1 }); },
  whoosh: () => tone({ freq: 900, to: 200, dur: 0.15, type: 'sawtooth', gain: 0.03 }),
  hit: () => { tone({ freq: 220, to: 60, dur: 0.16, type: 'sawtooth', gain: 0.08 }); tone({ freq: 1200, to: 300, dur: 0.06, gain: 0.03 }); },
  block: () => tone({ freq: 700, to: 500, dur: 0.1, type: 'triangle', gain: 0.05 }),
  ko: () => { tone({ freq: 300, to: 40, dur: 0.6, type: 'sawtooth', gain: 0.09 }); tone({ freq: 90, to: 30, dur: 0.7, gain: 0.08, delay: 0.1 }); },
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone({ freq: f, dur: 0.22, type: 'square', gain: 0.06, delay: i * 0.14 })),
  alarm: () => [0, 0.25, 0.5].forEach((d) => tone({ freq: 880, dur: 0.15, gain: 0.07, delay: d }))
};

export const sound = {
  get enabled() { return enabled; },
  setEnabled(value) {
    enabled = Boolean(value);
    if (enabled) {
      audio();
      EFFECTS.count();
    }
  },
  play(name) {
    if (!enabled || !EFFECTS[name]) return;
    try { EFFECTS[name](); } catch (_) { /* audio is optional */ }
  }
};
