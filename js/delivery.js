/*
 * HURRY HARD — the QWOP-ish delivery rig.
 *
 * The curler is a small articulated puppet with two two-link legs. Q/W and
 * O/P drive the left and right hip/knee. Kicking a planted leg backwards
 * pushes the whole body along the ice. The body has no full rigid-body solver,
 * but joints are simulated with springs and every push is generated from the
 * actual foot velocity and contact, so timing and alternating legs matter.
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
    startX: 152,
    hogX: 1040,
    legUpper: 88,
    legLower: 90,
    torsoLen: 118,
    headRadius: 24,
    baseHip: -0.56,
    baseKnee: 1.1,
    kickHip: 0.4,
    kickKnee: 0.02,
    tuckHip: -0.92,
    tuckKnee: 1.63,
    hipStiffness: 128,
    hipDamping: 17,
    kneeStiffness: 132,
    kneeDamping: 18,
    maxSpeed: 560,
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
      this.hipL = o.baseHip;
      this.hipR = o.baseHip;
      this.kneeL = o.baseKnee;
      this.kneeR = o.baseKnee;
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
      const target = (kick, tuck) => {
        if (tuck) return { hip: o.tuckHip, knee: o.tuckKnee };
        if (kick) return { hip: o.kickHip, knee: o.kickKnee };
        return { hip: o.baseHip, knee: o.baseKnee };
      };
      const tl = target(inp.q, inp.w);
      const tr = target(inp.o, inp.p);

      const spring = (value, vel, targetValue, stiffness, damping) => {
        vel += (targetValue - value) * stiffness * dt - vel * damping * dt;
        value += vel * dt;
        return [value, vel];
      };

      [this.hipL, this.hipVelL] = spring(
        this.hipL, this.hipVelL, tl.hip, o.hipStiffness, o.hipDamping
      );
      [this.kneeL, this.kneeVelL] = spring(
        this.kneeL, this.kneeVelL, tl.knee, o.kneeStiffness, o.kneeDamping
      );
      [this.hipR, this.hipVelR] = spring(
        this.hipR, this.hipVelR, tr.hip, o.hipStiffness, o.hipDamping
      );
      [this.kneeR, this.kneeVelR] = spring(
        this.kneeR, this.kneeVelR, tr.knee, o.kneeStiffness, o.kneeDamping
      );

      this.hipL = clamp(this.hipL, -1.25, 0.9);
      this.hipR = clamp(this.hipR, -1.25, 0.9);
      this.kneeL = clamp(this.kneeL, 0, 2.2);
      this.kneeR = clamp(this.kneeR, 0, 2.2);

      // --- leg geometry -------------------------------------------------
      const leg = (hip, knee) => {
        const hipX = 0;
        const hipY = 0;
        const kneeX = hipX - Math.sin(hip) * o.legUpper;
        const kneeY = hipY + Math.cos(hip) * o.legUpper;
        const shinAngle = hip + knee;
        const footX = kneeX - Math.sin(shinAngle) * o.legLower;
        const footY = kneeY + Math.cos(shinAngle) * o.legLower;
        return { kneeX, kneeY, footX, footY };
      };
      const l = leg(this.hipL, this.kneeL);
      const r = leg(this.hipR, this.kneeR);

      // Put the lowest foot on the ice. This gives a bobbing pelvis and keeps
      // the contact/support state honest.
      const lowest = Math.max(l.footY, r.footY);
      const ankleY = o.groundY - 10;
      this.pelvisY = ankleY - lowest;
      const footWorldY = (rel) => ankleY - (lowest - rel);
      this.footL = { x: this.x + l.footX, y: footWorldY(l.footY) };
      this.footR = { x: this.x + r.footX, y: footWorldY(r.footY) };
      this.contactL = lowest - l.footY < 4;
      this.contactR = lowest - r.footY < 4;

      // --- push ---------------------------------------------------------
      let push = 0;
      const pushLeg = (contact, footX, hipVel, kneeVel) => {
        if (!contact) return 0;
        if (footX > -10) return 0; // must actually be behind the hips
        const hipDrive = Math.max(0, hipVel);
        const kneeDrive = Math.max(0, -kneeVel);
        if (hipDrive < 0.12 && kneeDrive < 0.12) return 0;
        return hipDrive * 0.95 + kneeDrive * 0.5;
      };
      const pl = pushLeg(this.contactL, l.footX, this.hipVelL, this.kneeVelL);
      const pr = pushLeg(this.contactR, r.footX, this.hipVelR, this.kneeVelR);
      push = pl + pr;

      if (push > 0) {
        const impulse = push * 86 * dt;
        this.vx += impulse;
        this.lastPush = Math.min(1, this.lastPush + dt * 8);
        if (pl > 0) this.pushPulse.L = 1;
        if (pr > 0) this.pushPulse.R = 1;
        if (pl > 0 && this.contactL) this.emitSpray(this.footL, -1);
        if (pr > 0 && this.contactR) this.emitSpray(this.footR, 1);
      } else {
        this.lastPush = Math.max(0, this.lastPush - dt * 3);
      }
      this.pushPulse.L = Math.max(0, this.pushPulse.L - dt * 4);
      this.pushPulse.R = Math.max(0, this.pushPulse.R - dt * 4);

      // --- friction / drag ---------------------------------------------
      const contactCount = (this.contactL ? 1 : 0) + (this.contactR ? 1 : 0);
      const drag = 0.38 + 0.16 * contactCount;
      this.vx -= this.vx * drag * dt;
      this.vx = clamp(this.vx, 0, o.maxSpeed);
      this.x += this.vx * dt;

      // --- aim ----------------------------------------------------------
      const aimRate = 1.55;
      if (inp.d) this.aim += aimRate * dt;
      if (inp.a) this.aim -= aimRate * dt;
      this.aim = clamp(this.aim, -1, 1);

      // --- balance ------------------------------------------------------
      let drain = 0;
      if (this.hipL > 0.02 && this.hipR > 0.02) drain += 28;
      if (this.kneeL > 1.4 && this.kneeR > 1.4) drain += 34;
      if (this.hipL < -0.86 && this.hipR < -0.86) drain += 20;
      if (Math.abs(this.aim) > 0.9) drain += 9;
      if (this.vx > 500 && contactCount === 0) drain += 20;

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
      if (this.x > o.hogX) {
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
      return 1.42 + (this.vx / this.o.maxSpeed) * 1.22;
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
      if (this.x > this.o.hogX - 6) {
        return { ok: false, reason: "hog", label: "HOG LINE VIOLATION" };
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
        x: this.x + 102,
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
