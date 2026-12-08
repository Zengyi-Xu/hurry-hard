/*
 * HURRY HARD — curling stone physics
 *
 * A small JavaScript port of the FCV1 ("Friction-CurlVelocity v1") motion model
 * from DigitalCurling (digitalcurling/DigitalCurling, MIT License):
 *   src/simulator/src/fcv1/simulator_fcv1.cpp
 *
 * The original engine uses Box2D for collisions. This game only needs one
 * stone at a time, so collisions are omitted. The motion and curl equations
 * are kept verbatim, with the stone's frame advanced at a fixed step.
 *
 * Units are SI: metres, seconds, radians.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.CurlingPhysics = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const DIMS = Object.freeze({
    sheetHalfWidth: 2.375,
    hackY: 42.063,
    hogLineY: 32.004,
    teeLineY: 38.405,
    backLineY: 40.234,
    houseRadius: 1.829,
    stoneRadius: 0.145,
    stoneMass: 19.96,
    // House ring radii used by the original game (12-foot, 8-foot, 4-foot).
    rings: [1.829, 1.219, 0.610],
  });

  const FCV1 = Object.freeze({
    gravity: 9.80665,
    // -(0.00200985 / (v + 0.06385782) + 0.00626286) * g
    frictionA: 0.00200985,
    frictionB: 0.06385782,
    frictionC: 0.00626286,
    // sign(omega) * 0.00820 * v^-0.8
    curlA: 0.0082,
    curlExp: -0.8,
    // d omega / dt = -0.025 / max(v, 0.001)
    spinDecay: 0.025,
    defaultAngularVelocity: Math.PI / 2,
    defaultDt: 0.001,
  });

  const TIME_SCALE = 3.4;

  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const hypot = Math.hypot;

  function longitudinalAcceleration(speed) {
    return -(
      FCV1.frictionA / (speed + FCV1.frictionB) +
      FCV1.frictionC
    ) * FCV1.gravity;
  }

  function yawRate(speed, angularVelocity) {
    if (Math.abs(angularVelocity) < 1e-9 || speed < 1e-6) return 0;
    return (
      Math.sign(angularVelocity) *
      FCV1.curlA *
      Math.pow(Math.max(speed, 0.02), FCV1.curlExp)
    );
  }

  function spinDeceleration(speed) {
    return -FCV1.spinDecay / Math.max(speed, 0.001);
  }

  function createStone(options) {
    const o = options || {};
    const angularVelocity =
      o.angularVelocity == null
        ? FCV1.defaultAngularVelocity
        : Number(o.angularVelocity);
    return {
      x: Number(o.x) || 0,
      y: Number(o.y) || 0,
      vx: Number(o.vx) || 0,
      vy: Number(o.vy) || 0,
      angularVelocity,
      angle: Number(o.angle) || 0,
      // Optional diagnostic fields used by the HUD.
      distanceTravelled: 0,
      elapsed: 0,
    };
  }

  function copyStone(stone) {
    return {
      x: stone.x,
      y: stone.y,
      vx: stone.vx,
      vy: stone.vy,
      angularVelocity: stone.angularVelocity,
      angle: stone.angle,
      distanceTravelled: stone.distanceTravelled || 0,
      elapsed: stone.elapsed || 0,
    };
  }

  function stoneSpeed(stone) {
    return hypot(stone.vx, stone.vy);
  }

  function isStopped(stone) {
    return stoneSpeed(stone) < 1e-5;
  }

  /**
   * Advance one substep. Sweep controls are 0..1 intensities.
   * sweep = { depth, line, lineDir } where lineDir is -1, 0 or +1.
   *
   * The base equations are FCV1. Sweeping is an arcade extension:
   * it lowers the effective ice friction, damps curl, and adds a small
   * asymmetric lateral nudge. Those three effects are deliberately simple
   * and are not part of DigitalCurling's model.
   */
  function stepStone(stone, dt, sweep) {
    if (!(dt > 0)) return stone;
    const s = sweep || {};
    const depth = clamp(Number(s.depth) || 0, 0, 1);
    const line = clamp(Number(s.line) || 0, 0, 1);
    const lineDir = Math.sign(Number(s.lineDir) || 0);

    // Sweep strengths are tuned for the game's 3.4x time compression:
    // one second of held sweep should add a useful amount of distance,
    // not the four seconds of physical sliding that pass in that second.
    const frictionScale = clamp(
      1 - 0.16 * depth - 0.05 * line - 0.02 * Math.min(depth, line),
      0.72,
      1
    );
    const curlScale = clamp(
      1 - 0.08 * depth - 0.12 * line,
      0.6,
      1
    );

    const oldSpeed = stoneSpeed(stone);
    if (oldSpeed > 1e-9) {
      const acceleration = longitudinalAcceleration(oldSpeed) * frictionScale;
      const newSpeed = oldSpeed + acceleration * dt;
      if (newSpeed <= 0) {
        stone.vx = 0;
        stone.vy = 0;
      } else {
        const nx = stone.vx / oldSpeed;
        const ny = stone.vy / oldSpeed;
        const yaw =
          yawRate(oldSpeed, stone.angularVelocity) * curlScale * dt;
        const c = Math.cos(yaw);
        const sn = Math.sin(yaw);

        // Box2D's Vec2::Skew() gives (-y, x): positive spin curls to -x.
        const tx = -ny;
        const ty = nx;
        stone.vx =
          newSpeed * c * nx + newSpeed * sn * tx;
        stone.vy =
          newSpeed * c * ny + newSpeed * sn * ty;

        // Asymmetric sweep nudge. Small enough to assist the line, not teleport it.
        if (lineDir !== 0 && line > 0.01) {
          const speedFactor = clamp(oldSpeed / 2.0, 0.25, 1);
          stone.vx += lineDir * 0.018 * line * speedFactor * dt;
        }
      }

      // FCV1 spin decay. The sign is preserved until the spin is exhausted.
      if (Math.abs(stone.angularVelocity) > 1e-9) {
        const change = spinDeceleration(oldSpeed) * dt;
        if (Math.abs(stone.angularVelocity) <= Math.abs(change)) {
          stone.angularVelocity = 0;
        } else {
          stone.angularVelocity +=
            Math.sign(stone.angularVelocity) * change;
        }
      }
    }

    const dx = stone.vx * dt;
    const dy = stone.vy * dt;
    stone.x += dx;
    stone.y += dy;
    stone.distanceTravelled =
      (stone.distanceTravelled || 0) + hypot(dx, dy);
    stone.elapsed = (stone.elapsed || 0) + dt;
    stone.angle += stone.angularVelocity * dt;

    if (oldSpeed > 0 && stoneSpeed(stone) < 1e-6) {
      stone.vx = 0;
      stone.vy = 0;
    }
    return stone;
  }

  /**
   * Simulate a copy of a stone until it stops.
   *
   * opts:
   *   dt        fixed physics step (default 0.004)
   *   maxTime   safety cap in physics seconds (default 80)
   *   sweep     null, object, or function(state, elapsed) -> sweep object
   *   trailEvery number of steps between recorded trail points
   */
  function simulateToRest(source, opts) {
    const o = opts || {};
    const dt = o.dt || 0.004;
    const maxTime = o.maxTime || 80;
    const trailEvery = o.trailEvery || 0;
    const sweepFn =
      typeof o.sweep === "function"
        ? o.sweep
        : () => o.sweep || null;
    const stone = copyStone(source);
    const trail = trailEvery
      ? [{ x: stone.x, y: stone.y, t: 0 }]
      : null;

    let steps = 0;
    while (!isStopped(stone) && stone.elapsed < maxTime) {
      stepStone(stone, dt, sweepFn(stone, stone.elapsed));
      steps += 1;
      if (trail && steps % trailEvery === 0) {
        trail.push({
          x: stone.x,
          y: stone.y,
          t: stone.elapsed,
          speed: stoneSpeed(stone),
        });
      }
      if (!Number.isFinite(stone.x) || !Number.isFinite(stone.y)) break;
    }
    if (trail) trail.push({ x: stone.x, y: stone.y, t: stone.elapsed, speed: 0 });
    return { stone, trail, stopped: isStopped(stone), steps };
  }

  function predictTrajectory(source, opts) {
    const result = simulateToRest(source, Object.assign({}, opts, {
      trailEvery: (opts && opts.trailEvery) || 12,
    }));
    return result.trail || [];
  }

  function rangeForSpeed(v0, angularVelocity) {
    const stone = createStone({
      x: 0,
      y: 0,
      vx: 0,
      vy: Math.max(0, v0),
      angularVelocity:
        angularVelocity == null
          ? FCV1.defaultAngularVelocity
          : angularVelocity,
    });
    const result = simulateToRest(stone, { dt: 0.01, maxTime: 70 });
    return result.stone.y;
  }

  function shotVelocity(v0, aimRadians) {
    const a = Number(aimRadians) || 0;
    return {
      vx: Math.sin(a) * v0,
      vy: Math.cos(a) * v0,
    };
  }

  function houseRingFor(distance) {
    if (distance <= DIMS.rings[2]) return 1;
    if (distance <= DIMS.rings[1]) return 2;
    if (distance <= DIMS.rings[0]) return 3;
    return 0;
  }

  /**
   * Score a stopped stone against the skip's broom.
   * Points are arcade-style: 5 / 3 / 2 / 1 / 0.
   */
  function scoreStone(stone, target) {
    const t = target || { x: 0, y: DIMS.teeLineY };
    const distance = hypot(stone.x - t.x, stone.y - t.y);

    if (Math.abs(stone.x) > DIMS.sheetHalfWidth - DIMS.stoneRadius) {
      return {
        code: "out",
        points: 0,
        label: "OUT OF BOUNDS",
        distance,
        ring: 0,
        detail: "The stone left the sheet.",
      };
    }
    if (stone.y > DIMS.backLineY) {
      return {
        code: "out",
        points: 0,
        label: "THROUGH THE BACK",
        distance,
        ring: 0,
        detail: "Too much weight. The stone is out.",
      };
    }
    if (stone.y < DIMS.hogLineY + DIMS.stoneRadius) {
      return {
        code: "hog",
        points: 0,
        label: "HOG LINE FOUL",
        distance,
        ring: 0,
        detail: "It never made it past the hog line.",
      };
    }

    let points = 0;
    let label = "TOO FAR OUT";
    if (distance <= 0.15) {
      points = 5;
      label = "BUTTON";
    } else if (distance <= 0.6) {
      points = 3;
      label = "DRAW";
    } else if (distance <= 1.2) {
      points = 2;
      label = "IN THE HOUSE";
    } else if (distance <= DIMS.houseRadius) {
      points = 1;
      label = "EDGE OF THE HOUSE";
    }

    return {
      code: "score",
      points,
      label,
      distance,
      ring: houseRingFor(distance),
      detail: "",
    };
  }

  function formatDistance(metres) {
    if (!Number.isFinite(metres)) return "—";
    if (metres < 1) return Math.round(metres * 100) + " cm";
    return metres.toFixed(2) + " m";
  }

  return {
    DIMS,
    FCV1,
    TIME_SCALE,
    createStone,
    copyStone,
    stepStone,
    simulateToRest,
    predictTrajectory,
    rangeForSpeed,
    shotVelocity,
    scoreStone,
    houseRingFor,
    formatDistance,
    stoneSpeed,
    isStopped,
    longitudinalAcceleration,
    yawRate,
    spinDeceleration,
    _internal: { clamp, hypot },
  };
});
