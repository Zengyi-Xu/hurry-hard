/*
 * HURRY HARD — tiny WebAudio kit.
 * Everything is synthesized; no assets, no libraries.
 */
(function (root) {
  "use strict";

  class AudioEngine {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.noiseBuffer = null;
      this.muted = false;
      this.lastSweep = 0;
      this.stoneLoop = null;
      this._unlocked = false;
    }

    ensure() {
      if (this.ctx) {
        if (this.ctx.state === "suspended") this.ctx.resume();
        return this.ctx;
      }
      const Ctx = root.AudioContext || root.webkitAudioContext;
      if (!Ctx) return null;
      this.ctx = new Ctx();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.34;
      this.master.connect(this.ctx.destination);
      this.noiseBuffer = this.makeNoise(2.0);
      this._unlocked = true;
      return this.ctx;
    }

    makeNoise(seconds) {
      const ctx = this.ctx;
      const len = Math.floor(ctx.sampleRate * seconds);
      const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        last = last * 0.94 + white * 0.06;
        data[i] = last * 2.4 + white * 0.28;
      }
      return buffer;
    }

    setMuted(muted) {
      this.muted = !!muted;
      if (this.master && this.ctx) {
        this.master.gain.setTargetAtTime(
          this.muted ? 0 : 0.34,
          this.ctx.currentTime,
          0.03
        );
      }
    }

    toggleMute() {
      this.setMuted(!this.muted);
      return this.muted;
    }

    now() {
      return this.ctx ? this.ctx.currentTime : 0;
    }

    tone(opts) {
      if (!this.ensure()) return;
      const o = opts || {};
      const ctx = this.ctx;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t = ctx.currentTime;
      const dur = o.dur || 0.12;
      const level = o.gain == null ? 0.18 : o.gain;
      osc.type = o.type || "sine";
      osc.frequency.setValueAtTime(o.freq || 220, t);
      if (o.slide) {
        osc.frequency.exponentialRampToValueAtTime(
          Math.max(30, o.slide),
          t + dur
        );
      }
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(
        Math.max(0.0002, level),
        t + (o.attack || 0.006)
      );
      gain.gain.exponentialRampToValueAtTime(
        0.0001,
        t + dur
      );
      osc.connect(gain);
      gain.connect(this.master);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    }

    noise(opts) {
      if (!this.ensure()) return;
      const o = opts || {};
      const ctx = this.ctx;
      const src = ctx.createBufferSource();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      const t = ctx.currentTime;
      const dur = o.dur || 0.2;
      src.buffer = this.noiseBuffer;
      src.loop = true;
      filter.type = o.type || "bandpass";
      filter.frequency.setValueAtTime(o.freq || 1200, t);
      if (o.slide) {
        filter.frequency.exponentialRampToValueAtTime(
          Math.max(60, o.slide),
          t + dur
        );
      }
      filter.Q.value = o.q == null ? 0.8 : o.q;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(
        Math.max(0.0002, o.gain == null ? 0.1 : o.gain),
        t + (o.attack || 0.01)
      );
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.master);
      src.start(t);
      src.stop(t + dur + 0.03);
    }

    push(strength) {
      const s = Math.max(0.25, Math.min(1, strength || 0.6));
      this.tone({
        freq: 88 + Math.random() * 24,
        slide: 46,
        dur: 0.1,
        gain: 0.1 * s,
        type: "triangle",
      });
      this.noise({
        dur: 0.08,
        gain: 0.045 * s,
        freq: 720,
        slide: 240,
        type: "bandpass",
        q: 1.2,
      });
    }

    sweep() {
      const now = performance.now();
      if (now - this.lastSweep < 75) return;
      this.lastSweep = now;
      this.noise({
        dur: 0.16 + Math.random() * 0.08,
        gain: 0.075,
        freq: 1500 + Math.random() * 1300,
        slide: 380,
        type: "bandpass",
        q: 0.85,
      });
    }

    release() {
      this.tone({ freq: 150, slide: 58, dur: 0.35, gain: 0.14, type: "sine" });
      this.noise({
        dur: 0.5,
        gain: 0.1,
        freq: 1800,
        slide: 180,
        type: "highpass",
      });
    }

    tick() {
      this.tone({ freq: 660, dur: 0.04, gain: 0.05, type: "square" });
    }

    foul() {
      this.tone({ freq: 180, slide: 74, dur: 0.38, gain: 0.16, type: "sawtooth" });
      this.tone({
        freq: 133,
        slide: 60,
        dur: 0.44,
        gain: 0.12,
        type: "square",
      });
    }

    score(points) {
      const notes = points >= 5 ? [880, 1174, 1568, 2093] : points >= 2 ? [523, 784, 1046] : [330, 392];
      notes.forEach((f, i) => {
        setTimeout(() => {
          this.tone({ freq: f, dur: 0.14 + i * 0.03, gain: 0.09, type: "sine" });
        }, i * 90);
      });
    }

    startStone() {
      if (!this.ensure() || this.stoneLoop) return;
      const ctx = this.ctx;
      const src = ctx.createBufferSource();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      src.buffer = this.noiseBuffer;
      src.loop = true;
      filter.type = "lowpass";
      filter.frequency.value = 260;
      filter.Q.value = 0.7;
      gain.gain.value = 0.0001;
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.master);
      src.start();
      this.stoneLoop = { src, filter, gain };
    }

    updateStone(speed, frozen) {
      if (!this.stoneLoop || !this.ctx) return;
      const t = this.ctx.currentTime;
      const level = frozen ? 0.0001 : Math.min(0.09, 0.02 + speed * 0.018);
      this.stoneLoop.gain.gain.setTargetAtTime(level, t, 0.08);
      this.stoneLoop.filter.frequency.setTargetAtTime(
        180 + Math.min(320, speed * 70),
        t,
        0.1
      );
    }

    stopStone() {
      if (!this.stoneLoop || !this.ctx) return;
      const { src, gain } = this.stoneLoop;
      const t = this.ctx.currentTime;
      gain.gain.setTargetAtTime(0.0001, t, 0.06);
      try {
        src.stop(t + 0.3);
      } catch (e) {
        /* already stopped */
      }
      this.stoneLoop = null;
    }
  }

  root.AudioEngine = AudioEngine;
})(typeof globalThis !== "undefined" ? globalThis : this);
