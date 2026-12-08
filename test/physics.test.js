const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../js/physics.js');

function shot(v0, spin = Math.PI / 2, aim = 0) {
  const vel = P.shotVelocity(v0, aim);
  return P.createStone({ x: 0, y: 0, vx: vel.vx, vy: vel.vy, angularVelocity: spin });
}

test('FCV1 reference trajectory: 2.4 m/s draw', () => {
  const result = P.simulateToRest(shot(2.4), { dt: 0.001, maxTime: 70 });
  const s = result.stone;
  assert.ok(result.stopped);
  assert.ok(Math.abs(s.y - 38.23) < 0.15, `range ${s.y}`);
  assert.ok(Math.abs(s.x - -2.1) < 0.08, `curl ${s.x}`);
  assert.ok(s.elapsed > 27 && s.elapsed < 31, `time ${s.elapsed}`);
});

test('positive spin curls to -x and negative spin curls to +x', () => {
  const a = P.simulateToRest(shot(2.2, Math.PI / 2), { dt: 0.004 }).stone;
  const b = P.simulateToRest(shot(2.2, -Math.PI / 2), { dt: 0.004 }).stone;
  assert.ok(a.x < -1.4, `positive spin x=${a.x}`);
  assert.ok(b.x > 1.4, `negative spin x=${b.x}`);
});

test('sweeping extends range and can fight the curl', () => {
  const plain = P.simulateToRest(shot(2.0), { dt: 0.004, maxTime: 80 }).stone;
  const swept = P.simulateToRest(shot(2.0), {
    dt: 0.004,
    maxTime: 80,
    sweep: (state, t) => (t < 4 ? { depth: 1, line: 1, lineDir: 1 } : null),
  }).stone;
  assert.ok(swept.y > plain.y + 1.5, `swept ${swept.y} vs ${plain.y}`);
  assert.ok(swept.x > plain.x + 0.7, `curl ${swept.x} vs ${plain.x}`);
});

test('sweep line nudges the stone to the requested side', () => {
  const left = P.simulateToRest(shot(2.0), {
    dt: 0.004, maxTime: 80, sweep: { depth: 0, line: 1, lineDir: -1 },
  }).stone;
  const right = P.simulateToRest(shot(2.0), {
    dt: 0.004, maxTime: 80, sweep: { depth: 0, line: 1, lineDir: 1 },
  }).stone;
  assert.ok(right.x > left.x + 0.5, `left=${left.x} right=${right.x}`);
});

test('scoring gives the right rings and fouls', () => {
  const target = { x: 0, y: 38.405 };
  assert.equal(P.scoreStone({ x: 0.05, y: 38.4 }, target).points, 5);
  assert.equal(P.scoreStone({ x: 0.4, y: 38.4 }, target).points, 3);
  assert.equal(P.scoreStone({ x: 0.9, y: 38.4 }, target).points, 2);
  assert.equal(P.scoreStone({ x: 1.7, y: 38.4 }, target).points, 1);
  assert.equal(P.scoreStone({ x: 3.0, y: 38.4 }, target).code, 'out');
  assert.equal(P.scoreStone({ x: 0, y: 20 }, target).code, 'hog');
  assert.equal(P.scoreStone({ x: 0, y: 41 }, target).code, 'out');
});

test('rangeForSpeed is monotonic', () => {
  let last = 0;
  for (const v of [1.5, 1.8, 2.0, 2.2, 2.4, 2.6]) {
    const r = P.rangeForSpeed(v);
    assert.ok(r > last, `${v}: ${r} > ${last}`);
    last = r;
  }
});
