// Battle animation. IMPORTANT: this module is entertainment only.
// While the evaluation runs, both fighters trade identical, alternating blows with
// identical damage - nothing here depends on, predicts, or decides the outcome.
// Only after the real, validated scores arrive does `finisher()` set the final health
// bars from those scores (higher score = more health left) and show the K.O. / draw.

import { fighterSVG, FIGHTERS } from './fighters.js';
import { $, el } from './util.js';
import { sound } from './sound.js';

const HEALTH_FLOOR_WHILE_JUDGING = 55; // identical for both fighters
const DAMAGE_PER_HIT = 9;
const MIN_EXCHANGES = 4;

export class Arena {
  constructor() {
    this.slotA = $('#slot-a');
    this.slotB = $('#slot-b');
    this.fx = $('#fx');
    this.announceEl = $('#announce');
    this.flashEl = $('#flash');
    this.arena = $('#arena');
    this.cancelled = false;
    this.gen = 0; // bumped on every mount so a stale run can never drive a newer arena
    this.hp = { a: 100, b: 100 };
    this.timers = new Set();
    this.pending = new Set();
  }

  /** Returns a function that is true once this run was cancelled or superseded. */
  guard() {
    const g = this.gen;
    return () => this.cancelled || g !== this.gen;
  }

  mount(names) {
    this.cancel(); // stop any previous run (its pending sleeps resolve immediately)
    this.gen += 1;
    this.cancelled = false;
    this.names = names;
    for (const side of ['a', 'b']) {
      const slot = side === 'a' ? this.slotA : this.slotB;
      slot.replaceChildren();
      slot.innerHTML = `<div class="fighter ${FIGHTERS[side].variant}" id="fighter-${side}">${fighterSVG(FIGHTERS[side].variant)}</div>`;
      $(`#hud-name-${side}`).textContent = names[side];
    }
    this.fx.replaceChildren();
    this.announceEl.textContent = '';
    this.announceEl.className = 'announce';
    this.arena.classList.remove('shake');
    $('#hud-vs').textContent = 'VS';
    this.setHealth('a', 100, false);
    this.setHealth('b', 100, false);
  }

  fighter(side) {
    return $(`#fighter-${side}`);
  }

  setHealth(side, value) {
    this.hp[side] = value;
    const pct = Math.max(0, Math.min(100, Math.round(value)));
    $(`#hp-${side}`).style.width = `${pct}%`;
    $(`#health-${side}`).setAttribute('aria-valuenow', String(pct));
    $(`#hp-text-${side}`).textContent = `HP ${pct}%`;
    $(`#hp-${side}`).classList.toggle('low', pct <= 30);
  }

  // Cancellable sleep: resolves immediately when the arena is cancelled, so awaiting code can finish.
  sleep(ms) {
    return new Promise((resolve) => {
      if (this.cancelled) {
        resolve();
        return;
      }
      const entry = { resolve };
      entry.id = setTimeout(() => {
        this.pending.delete(entry);
        resolve();
      }, ms);
      this.pending.add(entry);
    });
  }

  cancel() {
    this.cancelled = true;
    for (const entry of this.pending) {
      clearTimeout(entry.id);
      entry.resolve();
    }
    this.pending.clear();
    for (const id of this.timers) clearTimeout(id);
    this.timers.clear();
  }

  say(text, kind = '') {
    this.announceEl.className = `announce show ${kind}`;
    this.announceEl.textContent = text;
    // restart CSS animation
    void this.announceEl.offsetWidth;
  }

  clearSay() {
    this.announceEl.className = 'announce';
  }

  flash(strong = false) {
    this.flashEl.className = 'flash';
    void this.flashEl.offsetWidth;
    this.flashEl.className = `flash go${strong ? ' strong' : ''}`;
  }

  sparks(side, count = 8) {
    const x = side === 'a' ? 30 : 70; // percent across the arena, near the defender
    for (let i = 0; i < count; i += 1) {
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.5;
      const dist = 40 + Math.random() * 50;
      const spark = el('span', { class: 'spark' });
      spark.style.left = `${x}%`;
      spark.style.setProperty('--dx', `${Math.cos(angle) * dist}px`);
      spark.style.setProperty('--dy', `${Math.sin(angle) * dist}px`);
      this.fx.append(spark);
      const id = setTimeout(() => { spark.remove(); this.timers.delete(id); }, 600);
      this.timers.add(id);
    }
    const pow = el('span', { class: 'impact', text: 'POW!' });
    pow.style.left = `${x}%`;
    this.fx.append(pow);
    const id2 = setTimeout(() => { pow.remove(); this.timers.delete(id2); }, 500);
    this.timers.add(id2);
  }

  async pulse(node, cls, ms) {
    node.classList.add(cls);
    await this.sleep(ms);
    node.classList.remove(cls);
  }

  /** 3-2-1-FIGHT intro. */
  async intro() {
    const dead = this.guard();
    for (const n of ['3', '2', '1']) {
      if (dead()) return;
      this.say(n, 'count');
      sound.play('count');
      await this.sleep(700);
    }
    if (dead()) return;
    this.say('FIGHT!', 'fight');
    sound.play('go');
    this.flash();
    await this.sleep(800);
    if (!dead()) this.clearSay();
  }

  /** One exchange: attacker lunges, defender is hit. Damage is identical for both sides. */
  async exchange(attacker, dead) {
    const defender = attacker === 'a' ? 'b' : 'a';
    const atk = this.fighter(attacker);
    const def = this.fighter(defender);
    if (!atk || !def) return;
    sound.play('whoosh');
    atk.classList.add('attack');
    await this.sleep(240);
    if (dead()) return;
    const blocked = this.hp[defender] - DAMAGE_PER_HIT < HEALTH_FLOOR_WHILE_JUDGING;
    if (blocked) {
      def.classList.add('block');
      sound.play('block');
      this.sparks(defender, 4);
    } else {
      def.classList.add('hit');
      sound.play('hit');
      this.flash();
      this.sparks(defender, 8);
      this.setHealth(defender, this.hp[defender] - DAMAGE_PER_HIT);
    }
    await this.sleep(420);
    if (dead()) return;
    atk.classList.remove('attack');
    def.classList.remove('hit', 'block');
    await this.sleep(260);
  }

  /** Keeps fighting until `isDone()` is true (and a few exchanges have been shown). */
  async spar(isDone, shouldAbort = () => false) {
    const dead = this.guard();
    let count = 0;
    let attacker = 'a';
    while (!dead() && !shouldAbort() && (count < MIN_EXCHANGES || !isDone())) {
      await this.exchange(attacker, dead);
      attacker = attacker === 'a' ? 'b' : 'a';
      count += 1;
    }
  }

  /**
   * Final sequence driven by the REAL scores. Health shown = 50 + 2.5 x score
   * difference (capped), so the higher-scoring prompt keeps more health.
   */
  async finisher(result) {
    const dead = this.guard();
    if (dead()) return;
    const diff = result.a.total - result.b.total;
    const finalA = result.winner === 'tie' ? 50 : Math.max(5, Math.min(95, 50 + diff * 2.5));
    const finalB = result.winner === 'tie' ? 50 : Math.max(5, Math.min(95, 50 - diff * 2.5));

    this.say('FINAL ROUND', 'count');
    await this.sleep(900);
    if (dead()) return;
    this.clearSay();

    this.fighter('a').classList.add('attack');
    this.fighter('b').classList.add('attack');
    sound.play('whoosh');
    await this.sleep(260);
    if (dead()) return;
    this.flash(true);
    this.arena.classList.add('shake');
    sound.play('hit');
    this.sparks('a', 10);
    this.sparks('b', 10);
    this.setHealth('a', finalA);
    this.setHealth('b', finalB);
    await this.sleep(900);
    if (dead()) return;
    this.arena.classList.remove('shake');
    this.fighter('a').classList.remove('attack');
    this.fighter('b').classList.remove('attack');
    if (result.winner === 'tie') {
      this.fighter('a').classList.add('stagger');
      this.fighter('b').classList.add('stagger');
      this.say('DRAW!', 'ko');
      $('#hud-vs').textContent = 'DRAW';
    } else {
      const loser = result.winner === 'a' ? 'b' : 'a';
      this.setHealth(loser, 0);
      this.fighter(loser).classList.add('ko');
      this.fighter(result.winner).classList.add('win');
      this.say('K.O.!', 'ko');
      $('#hud-vs').textContent = 'K.O.';
      sound.play('ko');
    }
    await this.sleep(1700);
    if (dead()) return;
    this.say(result.winner === 'tie' ? 'IT\'S A TIE!' : `${result.winnerName} WINS!`, 'win');
    sound.play('win');
    await this.sleep(2200);
  }
}
