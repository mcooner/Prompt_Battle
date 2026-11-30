// Countdown timer for the prompt-writing phase (start / pause / reset).
// Uses wall-clock time so it stays accurate even if the tab is throttled.

export class CountdownTimer {
  constructor({ onTick, onDone, onState }) {
    this.onTick = onTick;
    this.onDone = onDone;
    this.onState = onState || (() => {});
    this.totalMs = 0;
    this.remainingMs = 0;
    this.endAt = 0;
    this.handle = null;
    this.state = 'idle'; // idle | running | paused | done
  }

  configure(seconds) {
    this.stopLoop();
    this.totalMs = Math.max(0, Math.round(seconds * 1000));
    this.remainingMs = this.totalMs;
    this.setState('idle');
    this.onTick(this.remainingMs);
  }

  start() {
    if (this.state === 'running' || this.totalMs === 0) return;
    if (this.state === 'done') this.remainingMs = this.totalMs;
    this.endAt = Date.now() + this.remainingMs;
    this.setState('running');
    this.handle = setInterval(() => this.tick(), 200);
    this.tick();
  }

  pause() {
    if (this.state !== 'running') return;
    this.remainingMs = Math.max(0, this.endAt - Date.now());
    this.stopLoop();
    this.setState('paused');
    this.onTick(this.remainingMs);
  }

  reset() {
    this.stopLoop();
    this.remainingMs = this.totalMs;
    this.setState('idle');
    this.onTick(this.remainingMs);
  }

  tick() {
    this.remainingMs = Math.max(0, this.endAt - Date.now());
    this.onTick(this.remainingMs);
    if (this.remainingMs <= 0) {
      this.stopLoop();
      this.setState('done');
      this.onDone();
    }
  }

  stopLoop() {
    if (this.handle) clearInterval(this.handle);
    this.handle = null;
  }

  setState(state) {
    this.state = state;
    this.onState(state);
  }
}

export function formatClock(ms) {
  const totalSeconds = Math.ceil(ms / 1000);
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
