'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// Exercise the browser module with a small DOM double so a cancelled old
// finisher cannot mutate a newly mounted battle.
const source = fs.readFileSync(path.join(__dirname, '../public/js/battle.js'), 'utf8')
  .replace(/^import .*;\n/gm, '')
  .replace('export class Arena', 'class Arena') + '\nthis.Arena = Arena;';

function makeArena() {
  const changes = [];
  const node = { classList: { add: (...x) => changes.push(['add', ...x]), remove: (...x) => changes.push(['remove', ...x]) } };
  const context = { $: () => node, sound: { play() {} }, setTimeout, clearTimeout };
  vm.runInNewContext(source, context);
  const arena = Object.create(context.Arena.prototype);
  Object.assign(arena, { cancelled: false, gen: 1, arena: node, fighter: () => node,
    say() {}, clearSay() {}, flash() { changes.push(['flash']); },
    sparks() { changes.push(['sparks']); }, setHealth() { changes.push(['health']); } });
  let resume;
  arena.sleep = () => new Promise(resolve => { resume = resolve; });
  return { arena, changes, resume: () => resume() };
}

for (const sleepNumber of [2, 3]) {
  test(`superseded finisher stops after pending sleep ${sleepNumber}`, async () => {
    const { arena, changes, resume } = makeArena();
    const pending = arena.finisher({ a: { total: 80 }, b: { total: 60 }, winner: 'a' });
    for (let i = 1; i < sleepNumber; i++) {
      resume();
      await Promise.resolve();
    }
    arena.gen++;
    changes.length = 0;
    resume();
    await pending;
    assert.deepEqual(changes, []);
  });
}
