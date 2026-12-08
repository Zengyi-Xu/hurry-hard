const test = require('node:test');
const assert = require('node:assert/strict');
const { DeliveryRig } = require('../js/delivery.js');

const dt = 1 / 60;

function run(rig, seconds, inputFn) {
  let t = 0;
  while (t < seconds) {
    rig.update(dt, inputFn(t, rig));
    t += dt;
  }
  return t;
}

function prepareAndPush(rig, prepSeconds = 0.5) {
  run(rig, prepSeconds, () => ({ o: true }));
  rig.update(dt, { q: true, o: true });
  return rig;
}

test('idle curler stays in the hack', () => {
  const rig = new DeliveryRig();
  run(rig, 2, () => ({}));
  assert.equal(rig.x, rig.o.startX);
  assert.equal(rig.vx, 0);
  assert.equal(rig.pushUsed, false);
  assert.equal(rig.fallen, false);
  assert.equal(rig.contactL, true);
  assert.ok(Math.abs(rig.footL.x - rig.o.hackX) < 2, `hack foot x=${rig.footL.x}`);
});

test('one push launches the slide; further Q presses do nothing', () => {
  const rig = new DeliveryRig();
  prepareAndPush(rig, 0.5);
  assert.equal(rig.pushUsed, true);
  assert.ok(rig.vx > 450, `push vx=${rig.vx}`);
  const launchSpeed = rig.vx;
  const launchX = rig.x;

  run(rig, 0.4, () => ({ w: true, o: true }));
  const speedAfterGlide = rig.vx;
  const xAfterGlide = rig.x;
  assert.ok(speedAfterGlide < launchSpeed);
  assert.ok(xAfterGlide > launchX);

  // A second Q press is ignored: no new push.
  rig.update(dt, { w: true, o: true, q: true });
  rig.update(dt, { w: true, o: true, q: true });
  assert.ok(rig.vx <= speedAfterGlide, `vx jumped from ${speedAfterGlide} to ${rig.vx}`);
  assert.equal(rig.pushUsed, true);
});

test('extending the front leg with O before pushing gives a stronger push', () => {
  const weak = new DeliveryRig();
  weak.update(dt, { q: true });
  const strong = new DeliveryRig();
  prepareAndPush(strong, 0.5);
  assert.ok(strong.pushPower > weak.pushPower + 50, `strong=${strong.pushPower} weak=${weak.pushPower}`);
  assert.ok(strong.pushQuality > weak.pushQuality);
});

test('tucking the back leg with W preserves the glide', () => {
  const tucked = new DeliveryRig();
  prepareAndPush(tucked, 0.5);
  run(tucked, 1.1, () => ({ w: true, o: true }));

  const dragging = new DeliveryRig();
  prepareAndPush(dragging, 0.5);
  run(dragging, 1.1, () => ({ o: true }));

  assert.ok(tucked.vx > dragging.vx + 80, `tucked=${tucked.vx} dragging=${dragging.vx}`);
  assert.ok(tucked.x > dragging.x + 80, `tucked x=${tucked.x} dragging x=${dragging.x}`);
});

test('release carries the aim line and a usable speed', () => {
  const rig = new DeliveryRig();
  prepareAndPush(rig, 0.5);
  run(rig, 0.95, () => ({ w: true, o: true, a: true }));
  const release = rig.release();
  assert.equal(release.ok, true);
  assert.ok(release.v0 > 2.2 && release.v0 < 2.6, `v0=${release.v0}`);
  assert.ok(release.angle < 0);
});


test('cannot release before the release zone', () => {
  const rig = new DeliveryRig();
  prepareAndPush(rig, 0.5);
  run(rig, 0.2, () => ({ w: true, o: true }));
  const release = rig.release();
  assert.equal(release.ok, false);
  assert.equal(release.reason, 'early');
});

test('stone crossing the hog line is a foul', () => {
  const rig = new DeliveryRig();
  rig.o.hogX = 520;
  prepareAndPush(rig, 0.5);
  run(rig, 1.4, () => ({ w: true, o: true }));
  const release = rig.release();
  assert.equal(release.ok, false);
  assert.equal(release.reason, 'hog');
});

test('the slide stays stable when O and W are used', () => {
  const rig = new DeliveryRig();
  prepareAndPush(rig, 0.5);
  run(rig, 1.1, () => ({ w: true, o: true }));
  assert.equal(rig.fallen, false);
  assert.ok(rig.stability > 90);
});
