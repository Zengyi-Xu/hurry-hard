const test = require('node:test');
const assert = require('node:assert/strict');
const { DeliveryRig } = require('../js/delivery.js');

const dt = 1 / 60;

function simulate(rig, seconds, inputFn) {
  let t = 0;
  while (t < seconds && !rig.fallen && rig.x < rig.o.hogX) {
    rig.update(dt, inputFn(t, rig));
    t += dt;
  }
  return t;
}

test('idle curler stays at the hack', () => {
  const rig = new DeliveryRig();
  simulate(rig, 2, () => ({}));
  assert.equal(rig.x, rig.o.startX);
  assert.equal(rig.vx, 0);
  assert.equal(rig.fallen, false);
});

test('alternating Q/O drives the curler forward', () => {
  const rig = new DeliveryRig();
  let t = 0;
  while (t < 5 && rig.x < 940) {
    const c = t % 0.4;
    rig.update(dt, { q: c < 0.2, o: c >= 0.2 });
    t += dt;
  }
  assert.ok(rig.x >= 940, `x=${rig.x}`);
  assert.ok(rig.vx > 300, `vx=${rig.vx}`);
  assert.ok(t < 4.5, `reached the release zone in ${t}s`);
  const release = rig.release();
  assert.equal(release.ok, true);
  assert.ok(release.v0 > 2.0, `v0=${release.v0}`);
});

test('holding both kick keys makes the curler fall', () => {
  const rig = new DeliveryRig();
  simulate(rig, 5, () => ({ q: true, o: true }));
  assert.equal(rig.fallen, true);
  assert.ok(rig.x < rig.o.hogX);
});

test('aim is trimmed with A/D and release carries the line', () => {
  const rig = new DeliveryRig();
  simulate(rig, 2, (time) => {
    const c = time % 0.4;
    return { q: c < 0.2, o: c >= 0.2, a: time > 1.2 };
  });
  assert.ok(rig.aim < 0, `aim=${rig.aim}`);
  const release = rig.release();
  assert.equal(release.ok, true);
  assert.ok(release.angle < 0);
  assert.ok(release.v0 > 1.5);
});

test('crossing the hog line with the stone is a foul', () => {
  const rig = new DeliveryRig();
  rig.o.hogX = 300;
  simulate(rig, 4, (time) => {
    const c = time % 0.4;
    return { q: c < 0.2, o: c >= 0.2 };
  });
  const release = rig.release();
  assert.equal(release.ok, false);
  assert.equal(release.reason, 'hog');
});

test('stability recovers when the legs alternate', () => {
  const rig = new DeliveryRig();
  simulate(rig, 4, (time) => {
    const c = time % 0.4;
    return { q: c < 0.2, o: c >= 0.2 };
  });
  assert.equal(rig.fallen, false);
  assert.ok(rig.stability > 95);
});
