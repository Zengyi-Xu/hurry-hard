/*
 * HURRY HARD — the QWOP-ish delivery rig.
 *
 * The curler is a small articulated puppet with two two-link legs. O extends
 * the front/slider leg, Q drives the back leg against the hack exactly once,
 * W tucks the back leg, and P bends the front knee as a brake. The single
 * push is what sets the weight; after that the body glides on the slider.
 * The body has no full rigid-body solver, but joints are simulated with
 * springs and the push is gated by the back foot actually being on the hack.
 *
 * Coordinates are in stage pixels. The renderer uses the pose returned by
 * getPose(); no drawing happens here.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.DeliveryRig = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const P =
    typeof require === "function"
      ? require("./physics.js")
      : globalThis.CurlingPhysics;

  const DEFAULTS = Object.freeze({
    groundY: 792, // ankle line
    startX: 230,
    hogX: 1040,
    hackX: 142,
    releaseZoneX: 620,
    stoneOffset: 160,
    legUpper: 88,
    legLower: 90,
    torsoLen: 118,
    headRadius: 24,
    // Back leg: the gripper foot in the hack.
    backHip: 0.2,
    backKnee: 0.7,
    pushHip: 0.52,
    pushKnee: 0.02,
    tuckHip: 0.78,
    tuckKnee: 1.48,
    // Front leg: the slider foot that carries the slide.
    frontHip: -0.75,
    frontKnee: 0.3,
    lungeHip: -0.95,
    lungeKnee: 0.45,
    brakeHip: -0.78,
    brakeKnee: 1.15,
    hipStiffness: 128,
    hipDamping: 17,
    kneeStiffness: 132,
    kneeDamping: 18,
    maxSpeed: 620,
  });

  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const lerp = (a, b, t) => a + (b - a) * t;

  const rangeCache = new Map();

  class DeliveryRig {
    constructor(options) {
      this.o = Object.assign({}, DEFAULTS, options || {});
      this.reset();
    }

    reset(opts) {
      const o = this.o;
      this.spinSign = (opts && opts.spinSign) || 1;
      this.x = o.startX;
      this.vx = 0;
      this.elapsed = 0;
      this.hipL = o.backHip;
      this.hipR = o.frontHip;
      this.kneeL = o.backKnee;
      this.kneeR = o.frontKnee;
      this.hipVelL = 0;
      this.hipVelR = 0;
      this.kneeVelL = 0;
      this.kneeVelR = 0;
      this.aim = 0;
      this.stability = 100;
      this.fallen = false;
      this.fallTime = 0;
      this.fallAngle = 0;
      this.released = false;
      this.hogFoul = false;
      this.lastPush = 0;
      this.pushPulse = { L: 0, R: 0 };
      this.pushUsed = false;
      this.pushPower = 0;
      this.pushQuality = 0;
      this.pushFlash = 0;
      this.pushMissed = 0;
      this.earlyFlash = 0;
      this.prevQ = false;
      this.spray = [];
      this.contactL = true;
      this.contactR = true;
      this.footL = { x: 0, y: 0 };
      this.footR = { x: 0, y: 0 };
      this.pelvisY = 650;
      this.releaseAngle = 0;
      this.releaseV0 = 0;
      this._rangeKey = "";
      this._rangeValue = 0;
      this._pose = null;
      return this;
    }

    /** Called every fixed game tick. input = {q,w,o,p,a,d}. */
    update(dt, input) {
      if (this.released || this.fallen) {
        if (this.fallen) this.fallTime += dt;
        return;
      }
      dt = clamp(dt, 0, 1 / 30);
      const o = this.o;
      const inp = input || {};
      this.elapsed += dt;

      // --- joints -------------------------------------------------------
      // L is the back / gripper leg. R is the front / slider leg.
      const backTarget = inp.w
        ? { hip: o.tuckHip, knee: o.tuckKnee }
        : inp.q
        ? { hip: o.pushHip, knee: o.pushKnee }
        : { hip: o.backHip, knee: o.backKnee };
      const frontTarget = inp.p
        ? { hip: o.brakeHip, knee: o.brakeKnee }
        : inp.o
        ? { hip: o.lungeHip, knee: o.lungeKnee }
        : { hip: o.frontHip, knee: o.frontKnee };

      const spring = (value, vel, targetValue, stiffness, damping) => {
        vel += (targetValue - value) * stiffness * dt - vel * damping * dt;
        value += vel * dt;
        return [value, vel];
      };

      [this.hipL, this.hipVelL] = spring(
        this.hipL, this.hipVelL, backTarget.hip, o.hipStiffness, o.hipDamping
      );
      [this.kneeL, this.kneeVelL] = spring(
        this.kneeL, this.kneeVelL, backTarget.knee, o.kneeStiffness, o.kneeDamping
      );
      [this.hipR, this.hipVelR] = spring(
        this.hipR, this.hipVelR, frontTarget.hip, o.hipStiffness, o.hipDamping
      );
      [this.kneeR, this.kneeVelR] = spring(
        this.kneeR, this.kneeVelR, frontTarget.knee, o.kneeStiffness, o.kneeDamping
      );

      this.hipL = clamp(this.hipL, -1.25, 0.9);
      this.hipR = clamp(this.hipR, -1.25, 0.9);
      this.kneeL = clamp(this.kneeL, 0, 2.2);
      this.kneeR = clamp(this.kneeR, 0, 2.2);

      // --- leg geometry -------------------------------------------------
      const leg = (hip, knee) => {
        const kneeX = -Math.sin(hip) * o.legUpper;
        const kneeY = Math.cos(hip) * o.legUpper;
        const shinAngle = hip + knee;
        const footX = kneeX - Math.sin(shinAngle) * o.legLower;
        const footY = kneeY + Math.cos(shinAngle) * o.legLower;
        return { kneeX, kneeY, footX, footY };
      };
      const l = leg(this.hipL, this.kneeL);
      const r = leg(this.hipR, this.kneeR);

      // The lowest foot defines the pelvis height, so the puppet bobs
      // naturally as it loads, pushes and settles onto the slider.
      const lowest = Math.max(l.footY, r.footY);
      const ankleY = o.groundY - 10;
      this.pelvisY = ankleY - lowest;
      const footWorldY = (rel) => ankleY - (lowest - rel);
      this.footL = { x: this.x + l.footX, y: footWorldY(l.footY) };
      this.footR = { x: this.x + r.footX, y: footWorldY(r.footY) };
      this.contactL = lowest - l.footY < 4;
      this.contactR = lowest - r.footY < 4;

      // --- the one push -------------------------------------------------
      const wasQ = this.prevQ;
      this.prevQ = !!inp.q;
      if (inp.q && !wasQ && !this.pushUsed) {
        const footOnHack =
          this.contactL && Math.abs(this.footL.x - o.hackX) < 30;
        if (footOnHack && !inp.w) {
          // Preparing the front leg with O is what makes the push powerful.
          const frontSet = clamp((-this.hipR - 0.55) / 0.5, 0, 1);
          this.pushQuality = frontSet;
          this.pushPower =
            350 + frontSet * 170 + clamp(this.kneeL, 0, 1) * 30;
          this.vx = this.pushPower;
          this.pushUsed = true;
          this.pushFlash = 0.55;
          this.pushPulse.L = 1;
          this.emitSpray(this.footL, -1);
          this.emitSpray(this.footL, -1);
          this.emitSpray(this.footL, -1);
        } else {
          this.pushMissed = 0.5;
        }
      }
      this.pushFlash = Math.max(0, this.pushFlash - dt);
      this.pushMissed = Math.max(0, this.pushMissed - dt);
      this.earlyFlash = Math.max(0, this.earlyFlash - dt);
      this.pushPulse.L = Math.max(0, this.pushPulse.L - dt * 2.2);
      this.pushPulse.R = Math.max(0, this.pushPulse.R - dt * 3);

      // --- glide / drag -------------------------------------------------
      // One push, then friction. Dragging the back foot or braking with P
      // costs speed quickly.
      let drag = 0.06;
      if (this.pushUsed && this.contactL && !inp.w) drag += 0.45;
      if (inp.p) drag += 0.18;
      if (!this.pushUsed) this.vx = 0;
      this.vx -= this.vx * drag * dt;
      this.vx = clamp(this.vx, 0, o.maxSpeed);
      this.x += this.vx * dt;
      this.lastPush = this.pushUsed
        ? Math.min(1, this.lastPush + dt * 5)
        : Math.max(0, this.lastPush - dt * 3);

      // --- aim ----------------------------------------------------------
      const aimRate = 1.55;
      if (inp.d) this.aim += aimRate * dt;
      if (inp.a) this.aim -= aimRate * dt;
      this.aim = clamp(this.aim, -1, 1);

      // --- balance ------------------------------------------------------
      const contactCount = (this.contactL ? 1 : 0) + (this.contactR ? 1 : 0);
      let drain = 0;
      if (this.pushUsed && this.contactL && !inp.w) drain += 11;
      if (this.pushUsed && this.vx > 240 && this.hipR > -0.66) drain += 14;
      if (inp.p) drain += 7;
      if (Math.abs(this.aim) > 0.9) drain += 9;
      if (this.pushUsed && contactCount === 0) drain += 18;

      if (drain > 0) {
        this.stability -= drain * dt;
      } else {
        this.stability += 30 * dt;
      }
      this.stability = clamp(this.stability, 0, 100);
      if (this.stability <= 0) {
        this.fallen = true;
        this.fallTime = 0;
        this.vx *= 0.35;
      }

      // --- rules --------------------------------------------------------
      if (this.x + o.stoneOffset > o.hogX) {
        this.hogFoul = true;
        this.vx *= 0.55;
      }

      // --- cosmetic -----------------------------------------------------
      for (const s of this.spray) {
        s.life -= dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.vy += 500 * dt;
        s.vx *= 1 - 1.8 * dt;
      }
      this.spray = this.spray.filter((s) => s.life > 0);
      this._pose = null;
      this._rangeKey = "";
    }

    emitSpray(foot, dir) {
      if (this.spray.length > 90) return;
      for (let i = 0; i < 2; i++) {
        this.spray.push({
          x: foot.x + (Math.random() - 0.5) * 10,
          y: foot.y + 2,
          vx: -dir * (30 + Math.random() * 80) - this.vx * 0.06,
          vy: -20 - Math.random() * 60,
          life: 0.25 + Math.random() * 0.35,
          size: 1 + Math.random() * 2.4,
        });
      }
    }

    isPushing() {
      return this.lastPush > 0.15 && !this.fallen;
    }

    currentV0() {
      return 1.36 + (this.vx / this.o.maxSpeed) * 1.3;
    }

    estimateRange() {
      const v0 = Math.round(this.currentV0() * 100) / 100;
      const key = v0 + ":" + Math.sign(this.spinSign);
      if (key === this._rangeKey) return this._rangeValue;
      let range = rangeCache.get(key);
      if (range == null) {
        range = P.rangeForSpeed(v0, this.spinSign * Math.PI / 2);
        rangeCache.set(key, range);
      }
      this._rangeKey = key;
      this._rangeValue = range;
      return range;
    }

    /** Returns null if the athlete cannot release right now. */
    release() {
      if (this.fallen) {
        return { ok: false, reason: "fallen", label: "WIPEOUT" };
      }
      if (this.x + this.o.stoneOffset > this.o.hogX - 6) {
        return { ok: false, reason: "hog", label: "HOG LINE VIOLATION" };
      }
      if (this.x < this.o.releaseZoneX) {
        this.earlyFlash = 0.6;
        return { ok: false, reason: "early", label: "TOO EARLY" };
      }
      const v0 = this.currentV0();
      const angle = this.aim * 0.082;
      this.released = true;
      this.releaseV0 = v0;
      this.releaseAngle = angle;
      return {
        ok: true,
        v0,
        angle,
        spinSign: this.spinSign,
        x: this.x,
        speedPx: this.vx,
        stability: this.stability,
      };
    }

    getPose() {
      if (this._pose) return this._pose;
      const o = this.o;
      const l = this.legPose(this.hipL, this.kneeL);
      const r = this.legPose(this.hipR, this.kneeR);

      // Torso lean (in the side view). Add a little more lean with speed.
      const lean = 0.92 + (this.vx / o.maxSpeed) * 0.1;
      const pelvis = { x: this.x, y: this.pelvisY };
      const shoulder = {
        x: pelvis.x + Math.sin(lean) * o.torsoLen + this.aim * 7,
        y: pelvis.y - Math.cos(lean) * o.torsoLen,
      };
      const head = {
        x: shoulder.x + Math.sin(lean) * 34 + this.aim * 5,
        y: shoulder.y - Math.cos(lean) * 34,
      };
      const stone = {
        x: this.x + o.stoneOffset,
        y: o.groundY - 18,
      };
      const hand = {
        x: stone.x - 4,
        y: stone.y - 14,
      };
      // Elbow is chosen so the lead arm has a loose, human bend.
      const elbow = {
        x: lerp(shoulder.x, hand.x, 0.52) + 9,
        y: lerp(shoulder.y, hand.y, 0.52) - 12,
      };
      const backElbow = {
        x: shoulder.x - 46,
        y: shoulder.y + 16,
      };
      const backHand = {
        x: shoulder.x - 72 - this.aim * 6,
        y: shoulder.y + 26,
      };

      const pose = {
        x: this.x,
        vx: this.vx,
        pelvis,
        shoulder,
        head,
        stone,
        hand,
        elbow,
        backElbow,
        backHand,
        aim: this.aim,
        stability: this.stability,
        pushUsed: this.pushUsed,
        pushPower: this.pushPower,
        pushQuality: this.pushQuality,
        pushFlash: this.pushFlash,
        pushMissed: this.pushMissed,
        earlyFlash: this.earlyFlash,
        fallen: this.fallen,
        fallAngle: this.fallTime * 4.2,
        legs: [
          Object.assign({ side: "L", hip: this.hipL, knee: this.kneeL, contact: this.contactL, push: this.pushPulse.L }, l),
          Object.assign({ side: "R", hip: this.hipR, knee: this.kneeR, contact: this.contactR, push: this.pushPulse.R }, r),
        ],
        spray: this.spray,
        elapsed: this.elapsed,
      };
      this._pose = pose;
      return pose;
    }

    legPose(hip, knee) {
      const o = this.o;
      const kneeX = this.x - Math.sin(hip) * o.legUpper;
      const kneeY = this.pelvisY + Math.cos(hip) * o.legUpper;
      const shinAngle = hip + knee;
      const footX = kneeX - Math.sin(shinAngle) * o.legLower;
      const footY = this.pelvisY + Math.cos(hip) * o.legUpper +
        Math.cos(shinAngle) * o.legLower;
      return {
        knee: { x: kneeX, y: kneeY },
        foot: { x: footX, y: Math.min(footY, this.o.groundY - 10) },
      };
    }
  }

  return { DeliveryRig, DEFAULTS };
});
