/*
 * steady-hand — the baseline bot for HURRY HARD.
 *
 * Strategy:
 *   1. Hold O until the slide leg is extended.
 *   2. Push once with Q; tuck the back leg with W.
 *   3. Compute an aim that puts the natural (no-sweep) shot on the target's
 *      x coordinate, then trim with A/D.
 *   4. In the sweep phase, hold F until the projected stop reaches the
 *      target depth, and hold J/L until the projected line reaches the target.
 *
 * The harness calls reset() before each stone and act(state) at 120 Hz.
 */
"use strict";

const P = require("../js/physics.js");

const AIM_SCALE = 0.082;
const PLANNED_V0 = 2.33;

function finalX(v0, aim, spinSign) {
  const angle = aim * AIM_SCALE;
  const v = P.shotVelocity(v0, angle);
  const stone = P.createStone({
    x: 0,
    y: 0,
    vx: v.vx,
    vy: v.vy,
    angularVelocity: spinSign * (Math.PI / 2),
  });
  return P.simulateToRest(stone, { dt: 0.01, maxTime: 60 }).stone.x;
}

function chooseAim(targetX, spinSign) {
  // The final x is monotonic in aim: binary search the no-sweep landing.
  let lo = -1;
  let hi = 1;
  for (let i = 0; i < 22; i++) {
    const mid = (lo + hi) / 2;
    if (finalX(PLANNED_V0, mid, spinSign) < targetX) lo = mid;
    else hi = mid;
  }
  return Math.max(-1, Math.min(1, (lo + hi) / 2));
}

function project(stone) {
  return P.simulateToRest(stone, {
    dt: 0.01,
    maxTime: 60,
  }).stone;
}

module.exports = {
  name: "steady-hand",
  author: "lead",
  createBot() {
    return {
      reset(shot) {
        this.target = shot.target;
        this.spinSign = shot.spinSign;
        this.qSent = false;
        this.qRetryAt = 0;
        this.targetAim = null;
        this.depthOn = false;
        this.lineDir = 0;
        this.projection = null;
        this.lastProjectTick = -99;
        this.sweepDepth = 0;
        this.sweepLine = 0;
      },

      act(state) {
        if (state.phase === "delivery") return this.deliver(state);
        if (state.phase === "sweep") return this.sweep(state);
        return {};
      },

      deliver(state) {
        const d = state.delivery;

        if (!d.pushUsed) {
          if (d.frontSet >= 0.70 && !this.qSent) {
            this.qSent = true;
            return { o: true, q: true };
          }
          // If the first attempt missed the hack, retry after a short beat.
          if (this.qSent && state.time > this.qRetryAt + 0.3) {
            this.qSent = false;
            this.qRetryAt = state.time;
          }
          return { o: true };
        }

        if (this.targetAim == null) {
          this.targetAim = chooseAim(this.target.x, this.spinSign);
        }

        const input = { o: true, w: true };
        const err = this.targetAim - d.aim;
        if (err > 0.02) input.d = true;
        else if (err < -0.02) input.a = true;

        const aimReady = Math.abs(err) < 0.04;
        const inZone = d.x >= d.releaseZoneX + 2;
        const beforeLine = d.stoneX < d.hogX - 8;
        const forced = d.x >= d.releaseZoneX + 110;
        if (inZone && beforeLine && (aimReady || forced)) {
          input.space = true;
        }
        return input;
      },

      sweep(state) {
        const stone = state.stone;
        if (!stone) return {};
        const s = state.sweep;
        const t = state.target;

        // Re-project every other tick. It is cheap enough at 120 Hz and keeps
        // the controller responsive without recomputing the whole slide wildly.
        if (state.tick % 2 === 0 || state.tick - this.lastProjectTick > 4) {
          this.projection = project(stone);
          this.lastProjectTick = state.tick;
        }
        const stop = this.projection;
        if (!stop) return {};

        // Depth: stop when the natural projection reaches the target depth.
        if (
          !this.depthOn &&
          stop.y < t.y - 0.06 &&
          s.depthStamina > 0.03
        ) {
          this.depthOn = true;
        }
        if (this.depthOn && (stop.y >= t.y - 0.015 || s.depthStamina <= 0.01)) {
          this.depthOn = false;
        }

        // Line: J pushes left, L pushes right. Hysteresis avoids flicker.
        if (stop.x > t.x + 0.06) this.lineDir = -1;
        else if (stop.x < t.x - 0.06) this.lineDir = 1;
        else this.lineDir = 0;
        if (s.lineStamina <= 0.01) this.lineDir = 0;

        return {
          f: this.depthOn,
          j: this.lineDir === -1,
          l: this.lineDir === 1,
        };
      },
    };
  },
};
