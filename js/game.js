/*
 * HURRY HARD — game flow and input.
 *
 * P1: O extends the slide leg, Q pushes once from the hack, W tucks the back
 *     leg, P brakes; A/D trim aim; SPACE releases.
 * P2: F weight sweep.
 * P3: J/L line sweep.
 */
(function () {
  "use strict";

  const P = window.CurlingPhysics;
  const { DeliveryRig } = window.DeliveryRig;
  const { Renderer } = window;
  const { AudioEngine } = window;

  const W = 1440;
  const H = 900;
  const FIXED = 1 / 120;
  const SPIN = Math.PI / 2;

  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const lerp = (a, b, t) => a + (b - a) * t;

  function loadBest() {
    try {
      return Number(localStorage.getItem("hurryhard.best")) || 0;
    } catch (e) {
      return 0;
    }
  }

  function saveBest(value) {
    try {
      localStorage.setItem("hurryhard.best", String(value));
    } catch (e) {
      /* private mode, file:// etc. */
    }
  }

  function gradeFor(total) {
    if (total >= 13) {
      return {
        title: "ICE MACHINE",
        cn: "冰上机器",
        note: "The skip is buying the drinks. 这三个人看起来真的会 curling。",
      };
    }
    if (total >= 9) {
      return {
        title: "HOUSE PARTY",
        cn: "小屋派对",
        note: "有力度，有线路，也有一点运气。再来一局就能上双。",
      };
    }
    if (total >= 5) {
      return {
        title: "SWEEP TEAM",
        cn: "刷冰工具人",
        note: "至少扫得很响。冰壶之神暂时还没有拉黑你们。",
      };
    }
    return {
      title: "BROOM CLOSET",
      cn: "拖把间",
      note: "石头是扔出去了，方向是另外一回事。",
    };
  }

  class Game {
    constructor(canvas) {
      this.canvas = canvas;
      this.renderer = new Renderer(canvas);
      this.audio = new AudioEngine();
      this.delivery = new DeliveryRig();
      this.bestScore = loadBest();

      this.phase = "intro";
      this.time = 0;
      this.stateTime = 0;
      this.shotIndex = 0;
      this.totalScore = 0;
      this.shots = [];
      this.target = { x: 0.35, y: 38.7 };
      this.spinSign = 1;
      this.stone = null;
      this.trail = [];
      this.cameraY = 2;
      this.sweep = this.makeSweepState();
      this.sweepProjection = [];
      this.sweepPredictedStop = null;
      this.deliveryProjection = [];
      this.deliveryProjectedStop = null;
      this.result = null;
      this.pendingResult = null;
      this.pendingOutcome = null;
      this.releaseInfo = null;
      this.grade = null;
      this.muted = false;
      this.keys = {};
      this.pressed = new Set();
      this.lastPulse = { L: 0, R: 0 };

      this.projectionTimer = 0;
      this.trailTimer = 0;
      this.stoppedTimer = 0;
      this.sweepRunTime = 0;
      this.audioStone = false;

      this.makePreviewProjection();
      this.bindInput();

      this.last = performance.now();
      this.acc = 0;
      this.loop = this.loop.bind(this);
      requestAnimationFrame(this.loop);
    }

    makeSweepState() {
      return {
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
    }

    bindInput() {
      const keyMap = {
        KeyQ: "q",
        KeyW: "w",
        KeyO: "o",
        KeyP: "p",
        KeyA: "a",
        KeyD: "d",
        KeyF: "f",
        KeyJ: "j",
        KeyL: "l",
        KeyM: "m",
        KeyR: "r",
        Space: "space",
      };

      window.addEventListener("keydown", (e) => {
        const key = keyMap[e.code];
        if (!key) return;
        e.preventDefault();
        this.audio.ensure();
        if (!e.repeat && !this.keys[key]) this.pressed.add(key);
        this.keys[key] = true;
        if (this.phase === "intro" && key === "space") {
          // handled in update, but make the gesture immediate for audio
          this.audio.tick();
        }
      });

      window.addEventListener("keyup", (e) => {
        const key = keyMap[e.code];
        if (!key) return;
        e.preventDefault();
        this.keys[key] = false;
      });

      window.addEventListener("blur", () => {
        this.keys = {};
        this.pressed.clear();
      });

      this.canvas.addEventListener("pointerdown", () => {
        this.audio.ensure();
        this.canvas.focus();
        if (this.phase === "intro") {
          this.pressed.add("space");
        }
      });
    }

    // ------------------------------------------------------------------ setup
    startGame() {
      this.audio.ensure();
      this.audio.tick();
      this.shotIndex = 0;
      this.totalScore = 0;
      this.shots = [];
      this.grade = null;
      this.result = null;
      this.setupShot();
    }

    setupShot() {
      const spreadX = (Math.random() * 2 - 1) * 0.66;
      const spreadY = 37.35 + Math.random() * 1.9;
      this.target = { x: spreadX, y: spreadY };
      this.spinSign = this.shotIndex % 2 === 0 ? 1 : -1;

      this.delivery.reset({ spinSign: this.spinSign });
      this.stone = null;
      this.trail = [];
      this.cameraY = 2.0;
      this.sweep = this.makeSweepState();
      this.sweepProjection = [];
      this.sweepPredictedStop = null;
      this.result = null;
      this.pendingResult = null;
      this.pendingOutcome = null;
      this.releaseInfo = null;
      this.stoppedTimer = 0;
      this.sweepRunTime = 0;
      this.projectionTimer = 0;
      this.trailTimer = 0;
      this.audioStone = false;
      this.lastPulse = { L: 0, R: 0 };

      this.makePreviewProjection();
      this.phase = "brief";
      this.stateTime = 0;
    }

    startDelivery() {
      this.phase = "delivery";
      this.stateTime = 0;
      this.projectionTimer = 0;
      this.audio.tick();
      this.updateDeliveryProjection();
    }

    // -------------------------------------------------------------- projections
    makePreviewProjection() {
      const stone = this.previewStone(2.42, 0);
      const sim = P.simulateToRest(stone, {
        dt: 0.02,
        maxTime: 50,
        trailEvery: 14,
      });
      this.deliveryProjection = sim.trail || [];
      this.deliveryProjectedStop = sim.stone;
    }

    previewStone(v0, aim) {
      const v = P.shotVelocity(v0, aim);
      return P.createStone({
        x: 0,
        y: 0,
        vx: v.vx,
        vy: v.vy,
        angularVelocity: this.spinSign * SPIN,
      });
    }

    updateDeliveryProjection() {
      const rig = this.delivery;
      const aim = rig.aim * 0.082;
      const stone = this.previewStone(rig.currentV0(), aim);
      const sim = P.simulateToRest(stone, {
        dt: 0.02,
        maxTime: 50,
        trailEvery: 18,
      });
      this.deliveryProjection = sim.trail || [];
      this.deliveryProjectedStop = sim.stone;
    }

    updateSweepProjection() {
      if (!this.stone) return;
      const sim = P.simulateToRest(this.stone, {
        dt: 0.02,
        maxTime: 60,
        trailEvery: 20,
      });
      this.sweepProjection = sim.trail || [];
      this.sweepPredictedStop = sim.stone;
    }

    // ------------------------------------------------------------------ update
    loop(now) {
      const raw = Math.min(0.08, (now - this.last) / 1000);
      this.last = now;
      this.acc += raw;
      let steps = 0;
      while (this.acc >= FIXED && steps < 8) {
        this.update(FIXED);
        this.acc -= FIXED;
        steps += 1;
      }
      this.renderer.draw(this);
      requestAnimationFrame(this.loop);
    }

    update(dt) {
      this.time += dt;
      this.stateTime += dt;

      const space = this.pressed.has("space");
      const mute = this.pressed.has("m");
      const restart = this.pressed.has("r");
      this.pressed.clear();

      if (mute) {
        this.muted = this.audio.toggleMute();
        this.audio.tick();
      }

      switch (this.phase) {
        case "intro":
          if (space) this.startGame();
          break;
        case "brief":
          if (space || this.stateTime >= 3.2) this.startDelivery();
          break;
        case "delivery":
          this.updateDelivery(dt, space);
          break;
        case "release":
          this.updateRelease(dt);
          break;
        case "delivery_end":
          this.updateDeliveryEnd(dt);
          break;
        case "sweep":
          this.updateSweep(dt);
          break;
        case "result":
          if (space) this.advanceAfterResult();
          break;
        case "final":
          if (space || restart) this.startGame();
          break;
        default:
          break;
      }
    }

    updateDelivery(dt, space) {
      const rig = this.delivery;
      if (space) {
        const release = rig.release();
        if (release.ok) {
          this.beginRelease(release);
          return;
        }
        if (release.reason === "fallen") {
          this.beginDeliveryResult("fallen");
          return;
        }
        if (release.reason === "hog") {
          this.beginDeliveryResult("hog");
          return;
        }
        if (release.reason === "early") {
          this.audio.tick();
          return;
        }
      }

      rig.update(dt, this.keys);

      // push sound on each new foot strike
      for (const side of ["L", "R"]) {
        const v = rig.pushPulse[side];
        if (v > 0.85 && this.lastPulse[side] <= 0.85) {
          this.audio.push(side === "L" ? 0.55 : 0.62);
        }
        this.lastPulse[side] = v;
      }

      this.projectionTimer += dt;
      if (this.projectionTimer > 0.16) {
        this.projectionTimer = 0;
        this.updateDeliveryProjection();
      }

      if (rig.fallen) {
        this.beginDeliveryResult("fallen");
        return;
      }
      if (rig.hogFoul) {
        this.beginDeliveryResult("hog");
      }
    }

    beginRelease(release) {
      this.releaseInfo = release;
      const v = P.shotVelocity(release.v0, release.angle);
      this.stone = P.createStone({
        x: 0,
        y: 0,
        vx: v.vx,
        vy: v.vy,
        angularVelocity: release.spinSign * SPIN,
      });
      this.trail = [];
      this.sweep = this.makeSweepState();
      this.phase = "release";
      this.stateTime = 0;
      this.audio.release();
      this.audio.startStone();
      this.audioStone = true;
    }

    updateRelease(dt) {
      if (this.stateTime >= 0.55) {
        this.phase = "sweep";
        this.stateTime = 0;
        this.cameraY = 1.8;
        this.trail = [{ x: 0, y: 0 }];
        this.trailTimer = 0;
        this.updateSweepProjection();
        this.audio.startStone();
      }
    }

    beginDeliveryResult(reason) {
      if (this.phase === "delivery_end" || this.phase === "result") return;
      this.pendingOutcome = reason;
      this.phase = "delivery_end";
      this.stateTime = 0;
      this.audio.stopStone();
      this.audioStone = false;
      this.audio.foul();
      this.pendingResult = {
        fromDelivery: true,
        code: reason,
        points: 0,
        label: reason === "fallen" ? "WIPEOUT" : "HOG LINE VIOLATION",
        distance: 0,
        detail:
          reason === "fallen"
            ? "两个关节同时罢工。石头没有被扔出去。"
            : "出手太晚，石头在出手前就越过了 hog line。",
      };
    }

    updateDeliveryEnd(dt) {
      if (this.stateTime >= 1.15) {
        const result = this.pendingResult;
        this.pendingResult = null;
        this.pendingOutcome = null;
        this.enterResult(result);
      }
    }

    updateSweep(dt) {
      const stone = this.stone;
      if (!stone) return;
      const s = this.sweep;
      const k = this.keys;

      const wantDepth = !!k.f;
      const wantLeft = !!k.j;
      const wantRight = !!k.l;

      s.depthStamina = clamp(s.depthStamina, 0, 1);
      s.lineStamina = clamp(s.lineStamina, 0, 1);

      const depthActive = wantDepth && s.depthStamina > 0.005;
      const lineActive =
        (wantLeft || wantRight) &&
        !(wantLeft && wantRight) &&
        s.lineStamina > 0.005;

      s.depthHeld = depthActive;
      s.lineHeldLeft = lineActive && wantLeft;
      s.lineHeldRight = lineActive && wantRight;
      s.lineDir = lineActive ? (wantLeft ? -1 : 1) : 0;

      const depthTarget = depthActive ? 1 : 0;
      const lineTarget = lineActive ? 1 : 0;
      s.depth += (depthTarget - s.depth) * Math.min(1, 8 * dt);
      s.line += (lineTarget - s.line) * Math.min(1, 9 * dt);
      s.depth = clamp(s.depth, 0, 1);
      s.line = clamp(s.line, 0, 1);

      if (depthActive) {
        s.depthStamina -= 0.31 * dt;
        this.audio.sweep();
      } else {
        s.depthStamina += 0.17 * dt;
      }
      if (lineActive) {
        s.lineStamina -= 0.29 * dt;
        if (!depthActive) this.audio.sweep();
      } else {
        s.lineStamina += 0.17 * dt;
      }
      s.depthStamina = clamp(s.depthStamina, 0, 1);
      s.lineStamina = clamp(s.lineStamina, 0, 1);

      s.sync =
        s.depth > 0.55 && s.line > 0.55 && s.lineDir !== 0;

      const boost = s.sync ? 1.08 : 1;
      const sweepEffect = {
        depth: clamp(s.depth * boost, 0, 1),
        line: clamp(s.line * boost, 0, 1),
        lineDir: s.lineDir,
      };

      // Advance the FCV1 model with a few substeps. Game time is compressed:
      // real curling draws take ~25-30 seconds; this is an arcade game.
      const physDt = dt * P.TIME_SCALE;
      const substeps = 4;
      let out = false;
      for (let i = 0; i < substeps; i++) {
        P.stepStone(stone, physDt / substeps, sweepEffect);
        if (
          Math.abs(stone.x) > P.DIMS.sheetHalfWidth - P.DIMS.stoneRadius ||
          stone.y > P.DIMS.backLineY + 0.4
        ) {
          out = true;
          break;
        }
      }

      this.trailTimer += dt;
      if (this.trailTimer >= 0.055) {
        this.trailTimer = 0;
        this.trail.push({ x: stone.x, y: stone.y });
        if (this.trail.length > 500) this.trail.shift();
      }

      const speed = P.stoneSpeed(stone);
      this.cameraY = clamp(
        lerp(this.cameraY, clamp(stone.y + 1.75, 1.8, 38.4), Math.min(1, 5 * dt)),
        1.8,
        38.4
      );

      this.audio.updateStone(speed, false);

      this.projectionTimer += dt;
      if (this.projectionTimer > 0.2) {
        this.projectionTimer = 0;
        this.updateSweepProjection();
      }

      this.sweepRunTime += dt;

      if (out) {
        this.finishStone();
        return;
      }
      if (speed < 0.012) {
        this.stoppedTimer += dt;
        if (this.stoppedTimer > 0.75) {
          this.finishStone();
        }
      } else {
        this.stoppedTimer = 0;
      }
      if (this.sweepRunTime > 36) {
        this.finishStone();
      }
    }

    finishStone() {
      if (!this.stone) return;
      const result = P.scoreStone(this.stone, this.target);
      result.fromDelivery = false;
      result.stone = {
        x: this.stone.x,
        y: this.stone.y,
        angle: this.stone.angle,
      };
      this.audio.stopStone();
      this.audioStone = false;
      this.enterResult(result);
    }

    enterResult(result) {
      if (!result) return;
      this.result = result;
      this.phase = "result";
      this.stateTime = 0;
      this.stoppedTimer = 0;
      this.sweep.depthHeld = false;
      this.sweep.lineHeldLeft = false;
      this.sweep.lineHeldRight = false;
      this.sweep.depth = 0;
      this.sweep.line = 0;

      const record = {
        points: result.points || 0,
        label: result.label || "NO SCORE",
        distance: result.distance || 0,
        code: result.code,
        fromDelivery: !!result.fromDelivery,
      };
      this.shots[this.shotIndex] = record;
      this.totalScore += record.points;

      if (record.points > 0) this.audio.score(record.points);
      else this.audio.foul();
    }

    advanceAfterResult() {
      if (this.shotIndex >= 2) {
        this.finishGame();
        return;
      }
      this.shotIndex += 1;
      this.setupShot();
    }

    finishGame() {
      this.phase = "final";
      this.stateTime = 0;
      this.grade = gradeFor(this.totalScore);
      if (this.totalScore > this.bestScore) {
        this.bestScore = this.totalScore;
        saveBest(this.bestScore);
      }
      this.audio.stopStone();
      this.audioStone = false;
      this.audio.score(this.totalScore >= 9 ? 5 : 2);
    }
  }

  window.addEventListener("DOMContentLoaded", () => {
    const canvas = document.getElementById("game");
    window.__HURRY_HARD__ = new Game(canvas);
  });
})();
