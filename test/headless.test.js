const test = require('node:test');
const assert = require('node:assert/strict');
const { playGame, makeTargets } = require('../lib/headless-game.js');
const steady = require('../bots/steady-hand.js');

test('targets are deterministic per seed', () => {
  assert.deepEqual(makeTargets(2026), makeTargets(2026));
  assert.notDeepEqual(makeTargets(2026), makeTargets(2027));
  assert.equal(makeTargets(2026).length, 3);
});

test('steady-hand completes all three stones and scores well', () => {
  const result = playGame(steady, { seed: 2026 });
  assert.equal(result.shots.length, 3);
  assert.ok(result.total >= 12, `score=${result.total}`);
  assert.ok(result.total <= 15);
  for (const shot of result.shots) {
    assert.ok(['score', 'out', 'hog'].includes(shot.result.code));
  }
});

test('the same bot and seed produce the same result', () => {
  const a = playGame(steady, { seed: 4242 });
  const b = playGame(steady, { seed: 4242 });
  assert.equal(a.total, b.total);
  assert.equal(a.totalDistance, b.totalDistance);
  assert.deepEqual(a.shots, b.shots);
});

test('a bot that never pushes scores zero', () => {
  const idle = {
    name: 'idle',
    createBot() {
      return { act() { return {}; } };
    },
  };
  const result = playGame(idle, { seed: 2026 });
  assert.equal(result.total, 0);
  assert.equal(result.shots.length, 3);
  assert.equal(result.shots[0].result.code, 'hog');
});
