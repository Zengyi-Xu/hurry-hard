/*
 * HURRY HARD — headless match harness for bot competitions.
 *
 * This runs the same DeliveryRig and FCV1 stone model as the browser game,
 * without canvas/audio. A bot supplies the same key states a player would:
 *   delivery: o, q, w, p, a, d, space
 *   sweep:    f, j, l
 *
 * The harness owns time, stamina, scoring and the release edge. Bots never
 * set the stone position or score directly.
 */
"use strict";

const P = require("../js/physics.js");
const { DeliveryRig } = require("../js/delivery.js");

const DT = 1 / 120;
const TIME_SCALE = P.TIME_SCALE;

function mulberry32(seed) {
  let a = seed >>> 0;
  return function rng() {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeTargets(seed) {
  const rng = mulberry32(seed);
  return [0, 1, 2].map((shotIndex) => ({
    shotIndex,
    target: {
      x: (rng() * 2 - 1) * 0.66,
      y: 37.35 + rng() * 1.9,
    },
    spinSign: shotIndex % 2 === 0 ? 1 : -1,
  }));
}

function keyBool(v) {
  return !!v;
}

function normalizeInput(input) {
  const i = input || {};
  return {
    o: keyBool(i.o),
    q: keyBool(i.q),
    w: keyBool(i.w),
    p: keyBool(i.p),
    a: keyBool(i.a),
    d: keyBool(i.d),
    space: keyBool(i.space),
    f: keyBool(i.f),
    j: keyBool(i.j),
    l: keyBool(i.l),
  };
}

function deliveryState(rig, shot, tick, time) {
  return {
    phase: "delivery",
    tick,
    time,
    shotIndex: shot.shotIndex,
    target: { ...shot.target },
    spinSign: shot.spinSign,
    delivery: {
      x: rig.x,
      stoneX: rig.x + rig.o.stoneOffset,
      vx: rig.vx,
      v0: rig.currentV0(),
      estimateRange: rig.estimateRange(),
      aim: rig.aim,
      aimAngle: rig.aim * 0.082,
      hipL: rig.hipL,
      hipR: rig.hipR,
      kneeL: rig.kneeL,
      kneeR: rig.kneeR,
      frontSet: Math.max(0, Math.min(1, (-rig.hipR - 0.55) / 0.5)),
      pushUsed: rig.pushUsed,
      pushPower: rig.pushPower,
      pushQuality: rig.pushQuality,
      stability: rig.stability,
      contactL: rig.contactL,
      contactR: rig.contactR,
      footL: { ...rig.footL },
      footR: { ...rig.footR },
      releaseZoneX: rig.o.releaseZoneX,
      hogX: rig.o.hogX,
      stoneOffset: rig.o.stoneOffset,
      inReleaseZone: rig.x >= rig.o.releaseZoneX,
      canRelease:
        rig.x >= rig.o.releaseZoneX &&
        rig.x + rig.o.stoneOffset <= rig.o.hogX - 6,
    },
  };
}

function sweptState(sweep, stone, shot, tick, time) {
  return {
    phase: "sweep",
    tick,
    time,
    shotIndex: shot.shotIndex,
    target: { ...shot.target },
    spinSign: shot.spinSign,
    sweep: {
      depth: sweep.depth,
      line: sweep.line,
      lineDir: sweep.lineDir,
      depthStamina: sweep.depthStamina,
      lineStamina: sweep.lineStamina,
      sync: sweep.sync,
    },
    stone: stone
      ? {
          x: stone.x,
          y: stone.y,
          vx: stone.vx,
          vy: stone.vy,
          speed: P.stoneSpeed(stone),
          angularVelocity: stone.angularVelocity,
          angle: stone.angle,
        }
      : null,
  };
}

function updateSweepControls(sweep, input, dt) {
  const wantDepth = input.f;
  const wantLeft = input.j;
  const wantRight = input.l;

  const depthActive = wantDepth && sweep.depthStamina > 0.005;
  const lineActive =
    (wantLeft || wantRight) &&
    !(wantLeft && wantRight) &&
    sweep.lineStamina > 0.005;

  sweep.depthHeld = depthActive;
  sweep.lineHeldLeft = lineActive && wantLeft;
  sweep.lineHeldRight = lineActive && wantRight;
  sweep.lineDir = lineActive ? (wantLeft ? -1 : 1) : 0;

  const depthTarget = depthActive ? 1 : 0;
  const lineTarget = lineActive ? 1 : 0;
  sweep.depth += (depthTarget - sweep.depth) * Math.min(1, 8 * dt);
  sweep.line += (lineTarget - sweep.line) * Math.min(1, 9 * dt);
  sweep.depth = Math.max(0, Math.min(1, sweep.depth));
  sweep.line = Math.max(0, Math.min(1, sweep.line));

  if (depthActive) sweep.depthStamina -= 0.31 * dt;
  else sweep.depthStamina += 0.17 * dt;
  if (lineActive) sweep.lineStamina -= 0.29 * dt;
  else sweep.lineStamina += 0.17 * dt;

  sweep.depthStamina = Math.max(0, Math.min(1, sweep.depthStamina));
  sweep.lineStamina = Math.max(0, Math.min(1, sweep.lineStamina));
  sweep.sync = sweep.depth > 0.55 && sweep.line > 0.55 && sweep.lineDir !== 0;

  const boost = sweep.sync ? 1.08 : 1;
  return {
    depth: Math.max(0, Math.min(1, sweep.depth * boost)),
    line: Math.max(0, Math.min(1, sweep.line * boost)),
    lineDir: sweep.lineDir,
  };
}

function runDelivery(rig, bot, shot, track) {
  let tick = 0;
  let time = 0;
  let prevSpace = false;

  while (time < 8) {
    const state = deliveryState(rig, shot, tick, time);
    const input = normalizeInput(bot.act(state));
    const spaceEdge = input.space && !prevSpace;
    prevSpace = input.space;

    if (spaceEdge) {
      const release = rig.release();
      if (release.ok) {
        const v = P.shotVelocity(release.v0, release.angle);
        const stone = P.createStone({
          x: 0,
          y: 0,
          vx: v.vx,
          vy: v.vy,
          angularVelocity: release.spinSign * (Math.PI / 2),
        });
        return {
          released: true,
          stone,
          release,
          time,
          ticks: tick,
          trail: track ? [] : null,
        };
      }
      if (release.reason === "fell") {
        return { released: false, reason: "fallen", time, ticks: tick };
      }
      if (release.reason === "hog") {
        return { released: false, reason: "hog", time, ticks: tick };
      }
      // "early": keep sliding; the bot simply asked too soon.
    }

    rig.update(DT, input);
    if (rig.fallen) {
      return { released: false, reason: "fallen", time: time + DT, ticks: tick + 1 };
    }
    if (rig.hogFoul) {
      return { released: false, reason: "hog", time: time + DT, ticks: tick + 1 };
    }

    tick += 1;
    time += DT;
  }

  return { released: false, reason: "timeout", time, ticks: tick };
}

function runSweep(stone, bot, shot, track) {
  let tick = 0;
  let time = 0;
  let stoppedFor = 0;
  const sweep = {
    depth: 0,
    line: 0,
    lineDir: 0,
    depthHeld: false,
    lineHeldLeft: false,
    lineHeldRight: false,
    depthStamina: 1,
    lineStamina: 1,
    sync: false,
  };
  const trail = [];

  while (time < 24) {
    const state = sweptState(sweep, stone, shot, tick, time);
    const input = normalizeInput(bot.act(state));
    const effect = updateSweepControls(sweep, input, DT);

    const physDt = DT * TIME_SCALE;
    const substeps = 4;
    let out = false;
    for (let i = 0; i < substeps; i++) {
      P.stepStone(stone, physDt / substeps, effect);
      if (
        Math.abs(stone.x) > P.DIMS.sheetHalfWidth - P.DIMS.stoneRadius ||
        stone.y > P.DIMS.backLineY + 0.4
      ) {
        out = true;
        break;
      }
    }

    if (track && tick % 6 === 0) {
      trail.push({ x: stone.x, y: stone.y, t: time });
    }

    const speed = P.stoneSpeed(stone);
    if (speed < 0.012) {
      stoppedFor += DT;
      if (stoppedFor > 0.75) break;
    } else {
      stoppedFor = 0;
    }

    tick += 1;
    time += DT;
    if (out) break;
  }

  const score = P.scoreStone(stone, shot.target);
  return {
    score,
    stone: {
      x: stone.x,
      y: stone.y,
      angle: stone.angle,
      speed: P.stoneSpeed(stone),
    },
    sweep,
    time,
    ticks: tick,
    trail,
  };
}

/**
 * Run one 3-stone end.
 *
 * @param {object} botModule module exporting { name, createBot() }
 * @param {{seed?: number, track?: boolean}} options
 */
function playGame(botModule, options) {
  const o = options || {};
  const seed = Number.isFinite(o.seed) ? o.seed : 2026;
  if (!botModule || typeof botModule.createBot !== "function") {
    throw new Error("Bot module must export { name, createBot() }");
  }
  const bot = botModule.createBot();
  const targets = makeTargets(seed);
  const shots = [];

  for (const shot of targets) {
    if (!bot || typeof bot.act !== "function") {
      throw new Error("createBot() must return an object with act(state)");
    }
    if (typeof bot.reset === "function") {
      bot.reset({
        shotIndex: shot.shotIndex,
        target: { ...shot.target },
        spinSign: shot.spinSign,
        seed,
      });
    }

    const rig = new DeliveryRig();
    rig.reset({ spinSign: shot.spinSign });
    const delivery = runDelivery(rig, bot, shot, o.track);

    let result;
    if (!delivery.released) {
      result = {
        fromDelivery: true,
        code: delivery.reason === "hog" ? "hog" : delivery.reason === "fallen" ? "fallen" : "hog",
        points: 0,
        label:
          delivery.reason === "fallen"
            ? "WIPEOUT"
            : delivery.reason === "timeout"
            ? "NO DELIVERY"
            : "HOG LINE VIOLATION",
        distance: 0,
        detail: delivery.reason,
      };
    } else {
      const sweep = runSweep(delivery.stone, bot, shot, o.track);
      result = sweep.score;
      result.fromDelivery = false;
      result.stone = sweep.stone;
      result.sweepTime = sweep.time;
      if (o.track) result.trail = sweep.trail;
    }

    shots.push({
      shotIndex: shot.shotIndex,
      target: { ...shot.target },
      spinSign: shot.spinSign,
      release: delivery.release
        ? {
            v0: delivery.release.v0,
            angle: delivery.release.angle,
          }
        : null,
      result: {
        code: result.code,
        points: result.points,
        label: result.label,
        distance: result.distance,
      },
      stone: result.stone || null,
    });
  }

  const total = shots.reduce((sum, s) => sum + s.result.points, 0);
  const totalDistance = shots.reduce(
    (sum, s) =>
      sum + (s.result.code === "score" ? s.result.distance : 99),
    0
  );
  return {
    seed,
    bot: botModule.name || "anonymous",
    total,
    totalDistance: Math.round(totalDistance * 1000) / 1000,
    max: 15,
    shots,
  };
}

module.exports = {
  playGame,
  makeTargets,
  DT,
  TIME_SCALE,
};
