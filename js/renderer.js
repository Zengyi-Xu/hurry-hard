/*
 * HURRY HARD — monochrome canvas renderer.
 * All art is procedural: no images, no fonts, no external assets.
 */
(function (root) {
  "use strict";

  const P = root.CurlingPhysics;

  const W = 1440;
  const H = 900;
  const HEADER = 72;
  const STAGE_W = 1104;
  const PANEL_X = 1104;
  const PANEL_W = 336;

  const C = {
    ink: "#f3f0e7",
    paper: "#080808",
    paper2: "#101010",
    paper3: "#171717",
    dim: "#8e8b83",
    dim2: "#5e5c57",
    line: "rgba(243,240,231,0.18)",
    line2: "rgba(243,240,231,0.08)",
    ghost: "rgba(243,240,231,0.34)",
    black: "#050505",
  };

  const F = {
    display:
      '"Arial Black", "Helvetica Neue", "PingFang SC", "Hiragino Sans GB", sans-serif',
    sans: '"Helvetica Neue", "PingFang SC", "Hiragino Sans GB", Arial, sans-serif',
    serif: '"Times New Roman", "Songti SC", "SimSun", serif',
    mono: '"SFMono-Regular", Menlo, "Courier New", monospace',
  };

  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const easeOut = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
  const TAU = Math.PI * 2;

  class Renderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d");
      this.dpr = 1;
      this.snow = this.makeSnow(90);
      this.pebbles = this.makePebbles(780);
      this.resize();
      root.addEventListener("resize", () => this.resize());
    }

    resize() {
      const dpr = clamp(root.devicePixelRatio || 1, 1, 2.5);
      this.dpr = dpr;
      this.canvas.width = Math.round(W * dpr);
      this.canvas.height = Math.round(H * dpr);
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    makeSnow(count) {
      const out = [];
      let seed = 1337;
      const rnd = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
      };
      for (let i = 0; i < count; i++) {
        out.push({
          x: rnd() * W,
          y: rnd() * H,
          r: 0.5 + rnd() * 1.8,
          s: 6 + rnd() * 22,
          phase: rnd() * TAU,
          alpha: 0.15 + rnd() * 0.45,
        });
      }
      return out;
    }

    makePebbles(count) {
      const out = [];
      let seed = 90821;
      const rnd = () => {
        seed = (seed * 48271) % 2147483647;
        return (seed - 1) / 2147483646;
      };
      for (let i = 0; i < count; i++) {
        out.push({
          x: (rnd() * 2 - 1) * P.DIMS.sheetHalfWidth * 0.97,
          y: rnd() * 43.2,
          r: 0.35 + rnd() * 1.15,
          a: 0.03 + rnd() * 0.11,
        });
      }
      return out;
    }

    // ---------------------------------------------------------------- utils
    text(str, x, y, o) {
      const opts = o || {};
      const ctx = this.ctx;
      ctx.save();
      ctx.globalAlpha = opts.alpha == null ? 1 : opts.alpha;
      ctx.fillStyle = opts.color || C.ink;
      ctx.font = `${opts.weight || 400} ${opts.size || 16}px ${
        opts.font || F.sans
      }`;
      ctx.textAlign = opts.align || "left";
      ctx.textBaseline = opts.baseline || "alphabetic";
      if (opts.shadow) {
        ctx.shadowColor = "rgba(0,0,0,0.85)";
        ctx.shadowBlur = 8;
      }
      ctx.fillText(String(str), x, y);
      ctx.restore();
      return this;
    }

    fitText(str, x, y, maxWidth, o) {
      const opts = o || {};
      const ctx = this.ctx;
      let size = opts.size || 76;
      const min = opts.min || 24;
      ctx.save();
      ctx.font = `${opts.weight || 900} ${size}px ${opts.font || F.display}`;
      while (ctx.measureText(String(str)).width > maxWidth && size > min) {
        size -= 2;
        ctx.font = `${opts.weight || 900} ${size}px ${opts.font || F.display}`;
      }
      ctx.restore();
      this.text(str, x, y, Object.assign({}, opts, { size }));
      return size;
    }

    outlineText(str, x, y, o) {
      const opts = o || {};
      const ctx = this.ctx;
      ctx.save();
      ctx.globalAlpha = opts.alpha == null ? 1 : opts.alpha;
      ctx.strokeStyle = opts.color || C.ink;
      ctx.lineWidth = opts.width || 2;
      ctx.font = `${opts.weight || 900} ${opts.size || 120}px ${
        opts.font || F.display
      }`;
      ctx.textAlign = opts.align || "left";
      ctx.textBaseline = opts.baseline || "alphabetic";
      ctx.strokeText(String(str), x, y);
      ctx.restore();
      return this;
    }

    spaced(str, x, y, spacing, o) {
      const opts = o || {};
      const ctx = this.ctx;
      const chars = String(str).split("");
      ctx.save();
      ctx.font = `${opts.weight || 700} ${opts.size || 11}px ${
        opts.font || F.sans
      }`;
      ctx.textBaseline = "alphabetic";
      ctx.fillStyle = opts.color || C.ink;
      ctx.globalAlpha = opts.alpha == null ? 1 : opts.alpha;
      let cursor = x;
      if (opts.align === "right") {
        let width = 0;
        for (const ch of chars) width += ctx.measureText(ch).width + spacing;
        cursor = x - width + spacing;
      } else if (opts.align === "center") {
        let width = 0;
        for (const ch of chars) width += ctx.measureText(ch).width + spacing;
        cursor = x - width / 2 + spacing / 2;
      }
      for (const ch of chars) {
        ctx.fillText(ch, cursor, y);
        cursor += ctx.measureText(ch).width + spacing;
      }
      ctx.restore();
      return this;
    }

    line(x1, y1, x2, y2, color, width, dash) {
      const ctx = this.ctx;
      ctx.save();
      ctx.strokeStyle = color || C.ink;
      ctx.lineWidth = width || 1;
      if (dash) ctx.setLineDash(dash);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.restore();
      return this;
    }

    rect(x, y, w, h, fill, stroke, lw) {
      const ctx = this.ctx;
      ctx.save();
      if (fill) {
        ctx.fillStyle = fill;
        ctx.fillRect(x, y, w, h);
      }
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = lw || 1;
        ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
      }
      ctx.restore();
      return this;
    }

    roundRect(x, y, w, h, r, fill, stroke, lw) {
      const ctx = this.ctx;
      const rad = Math.min(r, w / 2, h / 2);
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(x + rad, y);
      ctx.arcTo(x + w, y, x + w, y + h, rad);
      ctx.arcTo(x + w, y + h, x, y + h, rad);
      ctx.arcTo(x, y + h, x, y, rad);
      ctx.arcTo(x, y, x + w, y, rad);
      ctx.closePath();
      if (fill) {
        ctx.fillStyle = fill;
        ctx.fill();
      }
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = lw || 1;
        ctx.stroke();
      }
      ctx.restore();
      return this;
    }

    circle(x, y, r, fill, stroke, lw) {
      const ctx = this.ctx;
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, Math.max(0.1, r), 0, TAU);
      if (fill) {
        ctx.fillStyle = fill;
        ctx.fill();
      }
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = lw || 1;
        ctx.stroke();
      }
      ctx.restore();
      return this;
    }

    keycap(x, y, w, h, label, sub, active, dark) {
      const fg = active ? C.black : C.ink;
      const bg = active ? C.ink : "rgba(8,8,8,0.92)";
      this.roundRect(x, y, w, h, 3, bg, active ? C.ink : C.line, 1.2);
      this.text(label, x + w / 2, y + h / 2 + (sub ? -2 : 5), {
        size: label.length > 2 ? 10 : 14,
        weight: 800,
        font: F.mono,
        color: fg,
        align: "center",
      });
      if (sub) {
        this.text(sub, x + w / 2, y + h - 5, {
          size: 7,
          weight: 600,
          font: F.sans,
          color: active ? "rgba(5,5,5,0.7)" : C.dim,
          align: "center",
        });
      }
      return this;
    }

    pill(text, x, y, o) {
      const opts = o || {};
      const size = opts.size || 10;
      const pad = opts.pad || 9;
      const ctx = this.ctx;
      ctx.save();
      ctx.font = `${opts.weight || 700} ${size}px ${opts.font || F.sans}`;
      const w = ctx.measureText(text).width + pad * 2;
      const h = opts.h || 24;
      this.roundRect(
        x,
        y,
        w,
        h,
        h / 2,
        opts.fill || "transparent",
        opts.stroke || C.line,
        opts.lw || 1
      );
      this.text(text, x + w / 2, y + h / 2 + size * 0.34, {
        size,
        weight: opts.weight || 700,
        font: opts.font || F.sans,
        color: opts.color || C.ink,
        align: "center",
      });
      ctx.restore();
      return w;
    }

    arrow(x1, y1, x2, y2, color, width, head) {
      const ctx = this.ctx;
      const ang = Math.atan2(y2 - y1, x2 - x1);
      const hs = head || 9;
      ctx.save();
      ctx.strokeStyle = color || C.ink;
      ctx.fillStyle = color || C.ink;
      ctx.lineWidth = width || 1.5;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(
        x2 - Math.cos(ang - 0.45) * hs,
        y2 - Math.sin(ang - 0.45) * hs
      );
      ctx.lineTo(
        x2 - Math.cos(ang + 0.45) * hs,
        y2 - Math.sin(ang + 0.45) * hs
      );
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return this;
    }

    hatch(x, y, w, h, gap, color, alpha) {
      const ctx = this.ctx;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, w, h);
      ctx.clip();
      ctx.globalAlpha = alpha == null ? 0.3 : alpha;
      ctx.strokeStyle = color || C.ink;
      ctx.lineWidth = 1;
      for (let i = -h; i < w + h; i += gap || 8) {
        ctx.beginPath();
        ctx.moveTo(x + i, y + h);
        ctx.lineTo(x + i + h, y);
        ctx.stroke();
      }
      ctx.restore();
      return this;
    }

    wrap(text, x, y, maxWidth, lineHeight, o) {
      const opts = o || {};
      const chars = String(text).split("");
      let line = "";
      let yy = y;
      for (const ch of chars) {
        const test = line + ch;
        const w = this.ctx.measureText(test).width;
        if (w > maxWidth && line) {
          this.text(line, x, yy, opts);
          line = ch;
          yy += lineHeight;
        } else {
          line = test;
        }
      }
      if (line) this.text(line, x, yy, opts);
      return yy;
    }

    // ---------------------------------------------------------------- frame
    draw(game) {
      const ctx = this.ctx;
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = C.paper;
      ctx.fillRect(0, 0, W, H);
      this.ctx.imageSmoothingEnabled = true;
      this.game = game;

      switch (game.phase) {
        case "intro":
          this.drawIntro(game);
          break;
        case "brief":
          this.drawBrief(game);
          break;
        case "delivery":
        case "release":
        case "delivery_end":
          this.drawDelivery(game);
          break;
        case "sweep":
          this.drawSweep(game);
          break;
        case "result":
          this.drawResult(game);
          break;
        case "final":
          this.drawFinal(game);
          break;
        default:
          this.drawIntro(game);
      }

      if (
        game.phase !== "intro" &&
        game.phase !== "final" &&
        game.phase !== "brief"
      ) {
        this.drawHeader(game);
      }
      this.drawSnow(game);
    }

    drawSnow(game) {
      if (game.phase === "final" || game.phase === "intro") return;
      const ctx = this.ctx;
      const t = game.time;
      ctx.save();
      for (const s of this.snow) {
        const x = (s.x + t * s.s * 0.45 + Math.sin(t * 0.4 + s.phase) * 16) % W;
        const y = (s.y + t * s.s * 0.12) % H;
        ctx.globalAlpha = s.alpha * 0.32;
        ctx.fillStyle = C.ink;
        ctx.fillRect(x, y, s.r, s.r);
      }
      this.ctx.restore();
    }

    // ---------------------------------------------------------------- header
    drawHeader(game) {
      const ctx = this.ctx;
      this.rect(0, 0, W, HEADER, "rgba(8,8,8,0.98)", null);
      this.line(0, HEADER, W, HEADER, C.line2, 1);

      // mark
      ctx.save();
      const mx = 32;
      const my = 36;
      this.circle(mx, my, 12, "transparent", C.ink, 1.2);
      this.circle(mx, my, 6, "transparent", C.ink, 1);
      this.circle(mx, my, 1.8, C.ink, null);
      this.line(mx + 16, my - 8, mx + 16, my + 8, C.ink, 1.4);
      ctx.restore();

      this.text("HURRY HARD", 58, 33, {
        size: 17,
        weight: 900,
        font: F.display,
      });
      this.text("冰壶乱斗 / LOCAL CO-OP", 58, 51, {
        size: 9,
        weight: 600,
        color: C.dim,
      });

      // shot indicator
      const shot = game.shotIndex;
      this.text("END 01 / 3 STONES", 580, 23, {
        size: 7,
        weight: 700,
        color: C.dim2,
      });
      this.text(`STONE ${shot + 1} / 3`, 580, 48, {
        size: 21,
        weight: 900,
        font: F.display,
      });
      for (let i = 0; i < 3; i++) {
        const x = 742 + i * 22;
        const done = i < shot || (i === shot && game.phase === "result");
        const current = i === shot && !done;
        this.circle(
          x,
          36,
          current ? 5.5 : 4,
          done ? C.ink : "transparent",
          done ? C.ink : current ? C.ink : C.dim2,
          current ? 1.5 : 1
        );
      }

      this.text("SCORE", 1290, 23, {
        size: 8,
        weight: 700,
        color: C.dim,
        align: "right",
      });
      this.text(String(game.totalScore).padStart(2, "0"), 1290, 58, {
        size: 36,
        weight: 900,
        font: F.display,
        align: "right",
      });
      this.text("/ 15", 1298, 56, {
        size: 9,
        weight: 600,
        color: C.dim,
        align: "left",
      });
      this.keycap(1352, 30, 24, 20, game.muted ? "×" : "♪", null, false);
      this.text("M", 1384, 45, { size: 8, color: C.dim2, weight: 700 });
    }

    // ---------------------------------------------------------------- intro
    drawIntro(game) {
      const ctx = this.ctx;
      this.rect(0, 0, W, H, C.paper, null);

      // giant house in the void
      const hx = 570;
      const hy = 700;
      const hr = 236;
      ctx.save();
      ctx.globalAlpha = 0.11;
      for (let i = 0; i < 3; i++) {
        this.circle(hx, hy, hr * [1, 0.666, 0.333][i], "transparent", C.ink, 2);
      }
      this.line(hx - hr - 40, hy, hx + hr + 40, hy, C.ink, 1);
      this.line(hx, hy - hr - 40, hx, hy + hr + 40, C.ink, 1);
      ctx.restore();

      // moving stone + dotted curl
      const t = game.time;
      const path = [];
      for (let i = 0; i <= 70; i++) {
        const u = i / 70;
        const x = 150 + u * 520 + Math.sin(u * Math.PI) * 55;
        const y = 860 - u * 360;
        path.push([x, y]);
      }
      ctx.save();
      ctx.setLineDash([2, 9]);
      ctx.strokeStyle = "rgba(243,240,231,0.22)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      path.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.stroke();
      ctx.restore();
      const u = (t * 0.08) % 1;
      const idx = Math.floor(u * (path.length - 1));
      this.circle(path[idx][0], path[idx][1], 8, C.ink, null);

      // top micro labels
      this.spaced("DIGITAL CURLING / LOCAL CO-OP", 64, 91, 2, {
        size: 9,
        weight: 700,
        color: C.dim,
      });
      this.line(64, 108, 720, 108, C.line, 1);

      this.text("A THREE-PLAYER CURLING DISASTER", 64, 160, {
        size: 12,
        weight: 700,
        color: C.dim,
      });
      this.spaced("三个人的冰壶 · 一个人负责摔", 64, 184, 1, {
        size: 13,
        weight: 500,
        color: C.ink,
      });

      this.text("HURRY", 52, 320, {
        size: 154,
        weight: 900,
        font: F.display,
        color: C.ink,
      });
      this.outlineText("HARD", 52, 456, {
        size: 154,
        weight: 900,
        font: F.display,
        color: C.ink,
        width: 2.5,
      });
      this.line(66, 484, 690, 484, C.ink, 1.5);

      this.text(
        "The stone is the easy part. The legs are not.",
        66,
        522,
        { size: 17, weight: 400, font: F.serif, color: C.ink }
      );
      this.text("石头是简单的，腿不是。", 66, 548, {
        size: 13,
        weight: 400,
        color: C.dim,
      });

      // white instruction slab
      const px = 820;
      this.rect(px, 0, W - px, H, C.ink, null);
      this.rect(px, 0, 4, H, C.black, null);
      this.text("HOW TO THROW / 三人分工", px + 48, 96, {
        size: 12,
        weight: 800,
        color: C.black,
      });
      this.text("ONE KEYBOARD. THREE JOBS. NO DIGNITY.", px + 48, 116, {
        size: 9,
        weight: 600,
        color: "rgba(5,5,5,0.52)",
      });

      const cards = [
        {
          n: "01",
          title: "THE SLIDER",
          cn: "P1 · 关节操作",
          keys: "O → Q / W",
          body: "先按 O 伸滑行腿，再按 Q 蹬一次，W 收后腿滑行；P 屈膝刹车。A/D 瞄准，空格出手。",
          sub: "Extend with O, push once with Q, tuck with W, brake with P. Aim with A/D. Release with SPACE.",
        },
        {
          n: "02",
          title: "THE WEIGHT",
          cn: "P2 · 力度",
          keys: "F",
          body: "按住 F 刷冰。减少摩擦，把石头送得更深。",
          sub: "Hold F. Less friction, more distance.",
        },
        {
          n: "03",
          title: "THE LINE",
          cn: "P3 · 路线",
          keys: "J / L",
          body: "按住 J 或 L 左右刷冰，修正 curl 和线路。",
          sub: "Hold J/L to sweep the line left or right.",
        },
      ];
      cards.forEach((card, i) => {
        const y = 180 + i * 188;
        this.text(card.n, px + 48, y + 42, {
          size: 52,
          weight: 900,
          font: F.display,
          color: "rgba(5,5,5,0.12)",
        });
        this.text("P" + (i + 1), px + 142, y + 14, {
          size: 9,
          weight: 800,
          color: "rgba(5,5,5,0.55)",
        });
        this.text(card.title, px + 142, y + 38, {
          size: 24,
          weight: 900,
          font: F.display,
          color: C.black,
        });
        this.text(card.cn, px + 142, y + 58, {
          size: 10,
          weight: 600,
          color: "rgba(5,5,5,0.55)",
        });
        this.text(card.keys, px + 48, y + 88, {
          size: 20,
          weight: 800,
          font: F.mono,
          color: C.black,
        });
        this.text(card.body, px + 48, y + 113, {
          size: 11,
          weight: 500,
          color: C.black,
        });
        this.text(card.sub, px + 48, y + 132, {
          size: 9,
          weight: 500,
          font: F.serif,
          color: "rgba(5,5,5,0.48)",
        });
        if (i < 2) this.line(px + 48, y + 156, W - 48, y + 156, "rgba(5,5,5,0.18)", 1);
      });

      this.text("ICE MODEL / FCV1 · DIGITAL CURLING", px + 48, 816, {
        size: 8,
        weight: 600,
        color: "rgba(5,5,5,0.42)",
      });
      this.text("3 STONES · ONE END · 15 POINTS", px + 48, 834, {
        size: 8,
        weight: 600,
        color: "rgba(5,5,5,0.42)",
      });

      // start prompt
      const pulse = 0.55 + Math.sin(game.time * 3.2) * 0.45;
      this.rect(64, 724, 356, 66, C.ink, null);
      this.text("PRESS SPACE TO THROW", 84, 752, {
        size: 18,
        weight: 900,
        font: F.display,
        color: C.black,
      });
      this.text("按空格开始 · 三个人共用键盘", 84, 772, {
        size: 10,
        weight: 600,
        color: "rgba(5,5,5,0.55)",
      });
      this.circle(390, 757, 5, `rgba(5,5,5,${pulse})`, null);

      this.text("M / MUTE", 64, 846, {
        size: 8,
        weight: 600,
        color: C.dim2,
      });
    }

    // ---------------------------------------------------------------- brief
    drawBrief(game) {
      const ctx = this.ctx;
      this.rect(0, 0, W, H, C.paper, null);

      // large schematic house on the left
      const hx = 380;
      const hy = 440;
      const scale = 164;
      ctx.save();
      ctx.globalAlpha = 0.62;
      for (let i = 0; i < 3; i++) {
        this.circle(
          hx,
          hy,
          P.DIMS.rings[i] * scale,
          "transparent",
          i === 0 ? C.ink : C.ghost,
          i === 0 ? 2 : 1
        );
      }
      this.line(hx - 330, hy, hx + 330, hy, C.line, 1);
      this.line(hx, hy - 330, hx, hy + 330, C.line, 1);
      ctx.restore();

      // target
      const tx = hx + game.target.x * scale;
      const ty = hy - (game.target.y - P.DIMS.teeLineY) * scale;
      this.circle(tx, ty, 18, "transparent", C.ink, 1.5);
      this.circle(tx, ty, 3, C.ink, null);
      this.line(tx - 30, ty, tx - 12, ty, C.ink, 1);
      this.line(tx + 12, ty, tx + 30, ty, C.ink, 1);
      this.line(tx, ty - 30, tx, ty - 12, C.ink, 1);
      this.line(tx, ty + 12, tx, ty + 30, C.ink, 1);
      this.text("SKIP'S BROOM", tx + 28, ty - 22, {
        size: 9,
        weight: 800,
        color: C.ink,
      });

      // a schematic curl path entering the house
      ctx.save();
      ctx.setLineDash([3, 10]);
      ctx.strokeStyle = "rgba(243,240,231,0.36)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(hx - 300, 850);
      ctx.bezierCurveTo(hx - 250, 700, tx - 120, ty + 170, tx, ty);
      ctx.stroke();
      ctx.restore();
      this.circle(hx - 300, 850, 7, C.ink, null);
      this.text("HACK", hx - 300, 870, {
        size: 7,
        weight: 600,
        color: C.dim2,
        align: "center",
      });

      // card
      const cx = 748;
      const cy = 138;
      const cw = 624;
      const ch = 636;
      this.rect(cx, cy, cw, ch, C.ink, null);
      this.rect(cx, cy, cw, 7, C.black, null);

      this.spaced("STONE BRIEFING", cx + 44, cy + 54, 2, {
        size: 10,
        weight: 800,
        color: "rgba(5,5,5,0.55)",
      });
      this.text(`STONE ${game.shotIndex + 1} / 3`, cx + 44, cy + 122, {
        size: 24,
        weight: 900,
        font: F.display,
        color: C.black,
      });

      const targetSide =
        Math.abs(game.target.x) < 0.05
          ? "CENTER"
          : game.target.x > 0
          ? `${game.target.x.toFixed(2)} m RIGHT`
          : `${Math.abs(game.target.x).toFixed(2)} m LEFT`;
      this.text("DRAW TO THE BROOM", cx + 44, cy + 190, {
        size: 44,
        weight: 900,
        font: F.display,
        color: C.black,
      });
      this.text("把石头送到扫帚标记", cx + 44, cy + 218, {
        size: 13,
        weight: 600,
        color: "rgba(5,5,5,0.55)",
      });

      this.line(cx + 44, cy + 246, cx + cw - 44, cy + 246, "rgba(5,5,5,0.18)", 1);
      this.text("TARGET", cx + 44, cy + 276, {
        size: 9,
        weight: 700,
        color: "rgba(5,5,5,0.45)",
      });
      this.text(targetSide, cx + 44, cy + 302, {
        size: 20,
        weight: 800,
        font: F.mono,
        color: C.black,
      });
      this.text("DEPTH", cx + 340, cy + 276, {
        size: 9,
        weight: 700,
        color: "rgba(5,5,5,0.45)",
      });
      this.text(`${game.target.y.toFixed(2)} m`, cx + 340, cy + 302, {
        size: 20,
        weight: 800,
        font: F.mono,
        color: C.black,
      });

      this.text("CURL", cx + 44, cy + 346, {
        size: 9,
        weight: 700,
        color: "rgba(5,5,5,0.45)",
      });
      this.arrow(
        cx + 54,
        cy + 378,
        cx + 54 + (game.spinSign > 0 ? -88 : 88),
        cy + 378,
        C.black,
        2,
        8
      );
      this.text(game.spinSign > 0 ? "LEFT" : "RIGHT", cx + 154, cy + 383, {
        size: 16,
        weight: 800,
        color: C.black,
      });
      this.text(
        game.spinSign > 0
          ? "正旋 · 石头会向左弯"
          : "逆旋 · 石头会向右弯",
        cx + 44,
        cy + 404,
        { size: 10, weight: 500, color: "rgba(5,5,5,0.55)" }
      );

      this.line(cx + 44, cy + 430, cx + cw - 44, cy + 430, "rgba(5,5,5,0.18)", 1);
      this.text("P1  O → Q → W  ·  A / D  ·  SPACE", cx + 44, cy + 464, {
        size: 11,
        weight: 700,
        font: F.mono,
        color: C.black,
      });
      this.text("P2  F  /  WEIGHT      P3  J / L  /  LINE", cx + 44, cy + 484, {
        size: 11,
        weight: 700,
        font: F.mono,
        color: C.black,
      });

      this.text("TIP / 小抄", cx + 44, cy + 530, {
        size: 8,
        weight: 800,
        color: "rgba(5,5,5,0.42)",
      });
      this.text(
        game.spinSign > 0
          ? "正旋会向左弯：瞄准时往右修一点，或者让 P3 往右刷。"
          : "逆旋会向右弯：瞄准时往左修一点，或者让 P3 往左刷。",
        cx + 44,
        cy + 550,
        { size: 9, weight: 500, color: "rgba(5,5,5,0.55)" }
      );

      const remain = Math.max(0, 3.2 - game.stateTime);
      this.text("SPACE / SKIP", cx + cw - 44, cy + ch - 42, {
        size: 9,
        weight: 700,
        color: "rgba(5,5,5,0.45)",
        align: "right",
      });
      this.text(`${remain.toFixed(1)}s`, cx + cw - 44, cy + ch - 24, {
        size: 12,
        weight: 700,
        font: F.mono,
        color: C.black,
        align: "right",
      });
    }

    // ---------------------------------------------------------------- delivery
    drawDelivery(game) {
      const rig = game.delivery;
      const t = game.time;
      const camX = -clamp((rig.x - 690) * 0.55, 0, 182);

      const ctx = this.ctx;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, HEADER, STAGE_W, H - HEADER);
      ctx.clip();

      this.rect(0, HEADER, STAGE_W, H - HEADER, C.paper, null);

      // horizon + ice
      const ground = 800;
      const grad = ctx.createLinearGradient(0, 540, 0, ground);
      grad.addColorStop(0, "rgba(243,240,231,0.015)");
      grad.addColorStop(1, "rgba(243,240,231,0.07)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 540, STAGE_W, ground - 540);

      // receding track lines
      ctx.save();
      for (let i = 0; i < 7; i++) {
        const yy = 590 + i * 34;
        this.line(0, yy, STAGE_W, yy, "rgba(243,240,231,0.04)", 1);
      }
      for (let i = 0; i < 14; i++) {
        const xx = ((i * 120 + t * 8) % 1440) - 160;
        this.line(xx, 590, xx - 80, ground, "rgba(243,240,231,0.025)", 1);
      }
      ctx.restore();

      // giant background type
      this.text("DELIVERY", 34, 250, {
        size: 150,
        weight: 900,
        font: F.display,
        color: "rgba(243,240,231,0.035)",
      });
      this.text("01", 922, 360, {
        size: 210,
        weight: 900,
        font: F.display,
        color: "rgba(243,240,231,0.045)",
      });

      // faint house at the far end (side-on)
      ctx.save();
      ctx.globalAlpha = 0.12;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.ellipse(
          980 + camX * 0.4,
          706,
          42 + i * 38,
          7 + i * 12,
          0,
          0,
          TAU
        );
        ctx.strokeStyle = C.ink;
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }
      ctx.restore();

      // ground line
      this.line(0, ground, STAGE_W, ground, C.ink, 2.4);

      // hack
      ctx.save();
      ctx.translate(camX, 0);
      this.rect(126, ground - 42, 34, 42, C.paper2, C.ink, 1.6);
      this.hatch(130, ground - 37, 26, 32, 7, C.ink, 0.3);
      this.text("HACK", 124, ground + 22, {
        size: 8,
        weight: 700,
        color: C.dim,
      });
      ctx.restore();

      // distance ticks
      for (let d = 0; d <= 36; d += 4) {
        const xx = 126 + d * 24 + camX;
        if (xx < -20 || xx > STAGE_W + 20) continue;
        this.line(xx, ground + 6, xx, ground + (d % 8 === 0 ? 18 : 11), C.dim2, 1);
        if (d % 8 === 0) {
          this.text(String(d), xx + 3, ground + 30, {
            size: 7,
            weight: 600,
            font: F.mono,
            color: C.dim2,
          });
        }
      }

      // hog line
      const hogScreen = (rig.o.hogX || 1040) + camX;
      ctx.save();
      ctx.setLineDash([8, 8]);
      this.line(hogScreen, 400, hogScreen, ground, C.ink, 1.4);
      ctx.restore();
      this.text("HOG LINE", hogScreen - 10, 418, {
        size: 9,
        weight: 800,
        color: C.ink,
        align: "right",
      });
      this.text("必须在此之前出手", hogScreen - 10, 434, {
        size: 9,
        weight: 500,
        color: C.dim,
        align: "right",
      });

      // speed streaks behind the curler
      if (rig.vx > 80) {
        const n = clamp(Math.floor(rig.vx / 55), 1, 8);
        for (let i = 0; i < n; i++) {
          const yy = 480 + ((i * 47 + t * 400) % 270);
          const len = 24 + (i % 3) * 20;
          const xx = rig.x + camX - 40 - ((t * 600 + i * 90) % 220);
          this.line(xx, yy, xx + len, yy, "rgba(243,240,231,0.12)", 1);
        }
      }

      // curler
      const pose = rig.getPose();
      this.drawAthlete(pose, game, camX, 1);

      // contextual one-push coach
      const keysNow = game.keys || {};
      if (!rig.pushUsed) {
        const frontSet = clamp((-rig.hipR - 0.55) / 0.5, 0, 1);
        const holdingO = !!keysNow.o && frontSet > 0.65;
        this.roundRect(40, 188, 292, 58, 3, C.ink, null);
        this.text(holdingO ? "Q / PUSH ONCE" : "HOLD O / EXTEND", 56, 213, {
          size: 15,
          weight: 900,
          font: F.display,
          color: C.black,
        });
        this.text(
          holdingO ? "前腿已伸出，现在按 Q 蹬一次" : "先把滑行腿伸出去，再蹬一次",
          56,
          233,
          { size: 9, weight: 500, color: "rgba(5,5,5,0.62)" }
        );
      } else if (rig.contactL && !keysNow.w && rig.vx > 40) {
        const pulse = 0.65 + Math.sin(t * 7) * 0.35;
        this.roundRect(40, 188, 292, 58, 3, C.paper, C.ink, 1.2);
        this.text("W / TUCK BACK LEG", 56, 213, {
          size: 14,
          weight: 900,
          font: F.display,
          color: C.ink,
          alpha: pulse,
        });
        this.text("后脚还在拖冰，收腿才能保住速度", 56, 233, {
          size: 9,
          weight: 500,
          color: C.dim,
        });
      }

      if (rig.pushMissed > 0.05) {
        this.text("PUSH MISSED / 后脚不在 hack", 40, 270, {
          size: 9,
          weight: 800,
          color: C.ink,
          alpha: clamp(rig.pushMissed * 2, 0, 1),
        });
      }
      if (rig.earlyFlash > 0.05) {
        this.text("TOO EARLY / 再滑一点", 40, 270, {
          size: 9,
          weight: 800,
          color: C.ink,
          alpha: clamp(rig.earlyFlash * 2, 0, 1),
        });
      }
      if (rig.pushFlash > 0.02) {
        const a = clamp(rig.pushFlash / 0.55, 0, 1);
        this.text("PUSH!", rig.x + camX - 110, 470, {
          size: 54,
          weight: 900,
          font: F.display,
          color: C.ink,
          alpha: a,
        });
        this.text(
          `${Math.round(rig.pushPower)} / SET ${Math.round(rig.pushQuality * 100)}%`,
          rig.x + camX - 104,
          500,
          { size: 10, weight: 700, font: F.mono, color: C.dim, alpha: a }
        );
      }

      // release prompt
      const inReleaseZone = rig.x > rig.o.releaseZoneX;
      const canRelease = rig.x < rig.o.hogX - 6 && !rig.fallen;
      if (canRelease && inReleaseZone) {
        const pulse = 0.6 + Math.sin(t * 7) * 0.4;
        this.text("SPACE", 80, 676, {
          size: 11,
          weight: 800,
          font: F.mono,
          color: C.ink,
          alpha: 0.7,
        });
        this.text("RELEASE", 136, 676, {
          size: 11,
          weight: 800,
          color: C.ink,
          alpha: pulse,
        });
        this.line(80, 686, 238, 686, C.ink, 1);
        this.arrow(250, 682, 294, 682, C.ink, 1.4, 7);
      }

      // top progress / timing bar
      this.drawDeliveryProgress(game, camX);

      // bottom controls
      this.drawDeliveryControls(game);

      // release flash
      if (game.phase === "release") {
        const u = clamp(game.stateTime / 0.52, 0, 1);
        ctx.save();
        ctx.globalAlpha = (1 - u) * 0.22;
        ctx.fillStyle = C.ink;
        ctx.fillRect(0, HEADER, STAGE_W, H - HEADER);
        ctx.restore();
        this.rect(0, 392, STAGE_W, 176, "rgba(8,8,8,0.86)", null);
        this.line(0, 392, STAGE_W, 392, C.ink, 1.5);
        this.line(0, 568, STAGE_W, 568, C.ink, 1.5);
        this.text("RELEASE", 44, 500, {
          size: 98,
          weight: 900,
          font: F.display,
          color: C.ink,
        });
        const info = game.releaseInfo || { v0: rig.releaseV0, angle: rig.releaseAngle };
        this.text(
          `${(info.v0 || 0).toFixed(2)} m/s  /  LINE ${(
            ((info.angle || 0) * 180) /
            Math.PI
          ).toFixed(1)}°`,
          48,
          538,
          { size: 14, weight: 700, font: F.mono, color: C.dim }
        );
      }

      ctx.restore();

      // right panel (outside the stage clip)
      this.drawDeliveryPanel(game);

      if (game.phase === "delivery_end" && game.pendingOutcome) {
        const u = clamp(game.stateTime / 0.32, 0, 1);
        ctx.save();
        ctx.globalAlpha = 0.88 * u;
        ctx.fillStyle = C.paper;
        ctx.fillRect(0, HEADER, W, H - HEADER);
        ctx.restore();
        const isFall = game.pendingOutcome === "fallen";
        this.text(isFall ? "WIPEOUT" : "HOG LINE VIOLATION", 44, 430, {
          size: isFall ? 124 : 82,
          weight: 900,
          font: F.display,
          color: C.ink,
        });
        this.text(
          isFall
            ? "关节，不听使唤。"
            : "出手太晚。石头在出手前就越线了。",
          50,
          486,
          { size: 19, weight: 500, color: C.dim }
        );
        this.line(50, 510, 700, 510, C.line, 1);
        this.text(isFall ? "THE LEGS HAVE LEFT THE CHAT" : "RELEASE BEFORE THE LINE", 50, 538, {
          size: 9,
          weight: 700,
          color: C.dim2,
        });
      }

      if (game.phase === "release") {
        // A tiny film-frame marker around the whole stage.
        this.rect(18, HEADER + 18, STAGE_W - 36, H - HEADER - 36, "transparent", C.line2, 1);
      }
    }

    drawDeliveryProgress(game, camX) {
      const rig = game.delivery;
      const x0 = 40;
      const x1 = 1064;
      const y = 110;
      const u = clamp(
        (rig.x + rig.o.stoneOffset - rig.o.startX) /
          (rig.o.hogX - rig.o.startX),
        0,
        1
      );
      this.line(x0, y, x1, y, C.line, 1);
      // release zone, measured at the stone rather than the body
      const rz0 =
        x0 +
        ((rig.o.releaseZoneX + rig.o.stoneOffset - rig.o.startX) /
          (rig.o.hogX - rig.o.startX)) *
          (x1 - x0);
      this.line(rz0, y - 4, rz0, y + 4, C.ink, 2);
      this.line(x1, y - 8, x1, y + 8, C.ink, 2);
      this.text("HACK", x0, y - 10, { size: 7, weight: 700, color: C.dim2 });
      this.text("HOG", x1, y - 10, {
        size: 7,
        weight: 700,
        color: C.dim2,
        align: "right",
      });
      this.text("RELEASE ZONE", rz0 + 8, y - 10, {
        size: 7,
        weight: 700,
        color: C.ink,
      });
      const stoneMarker = x0 + u * (x1 - x0);
      this.circle(stoneMarker, y, 5, C.ink, C.paper, 1.5);
      this.text("STONE", stoneMarker, y + 16, {
        size: 6,
        weight: 700,
        color: C.dim2,
        align: "center",
      });

      const speed = rig.vx / rig.o.maxSpeed;
      this.text(`${Math.round(speed * 100)}%`, 40, 148, {
        size: 24,
        weight: 900,
        font: F.display,
        color: C.ink,
      });
      this.text(`${rig.pushUsed ? "GLIDE" : "ONE PUSH"} / 预计出手 ${rig.currentV0().toFixed(2)} m/s`, 42, 164, {
        size: 8,
        weight: 700,
        color: C.dim,
      });
      this.rect(180, 136, 580, 6, "rgba(243,240,231,0.12)", null);
      this.rect(180, 136, 580 * clamp(speed, 0, 1), 6, C.ink, null);
      this.text("BALANCE", 780, 142, {
        size: 8,
        weight: 700,
        color: C.dim,
        align: "right",
      });
      for (let i = 0; i < 10; i++) {
        const lit = i < Math.ceil((rig.stability / 100) * 10);
        this.rect(790 + i * 12, 134, 8, 8, lit ? C.ink : "rgba(243,240,231,0.14)", null);
      }
      this.text(
        rig.fallen ? "DOWN" : rig.stability < 35 ? "WOBBLE" : "STABLE",
        1040,
        142,
        {
          size: 8,
          weight: 800,
          color: rig.stability < 35 ? C.ink : C.dim,
          align: "right",
        }
      );
    }

    drawDeliveryControls(game) {
      const y = 806;
      this.rect(0, y, STAGE_W, H - y, "rgba(8,8,8,0.97)", null);
      this.line(0, y, STAGE_W, y, C.line, 1);
      const keys = game.keys || {};
      const by = y + 22;
      const cap = 28;

      this.text("P1 / ONE PUSH", 20, y + 14, {
        size: 8,
        weight: 800,
        color: C.dim,
      });
      this.keycap(20, by, cap, cap, "Q", "蹬", !!keys.q);
      this.keycap(52, by, cap, cap, "W", "收", !!keys.w);
      this.keycap(92, by, cap, cap, "O", "伸", !!keys.o);
      this.keycap(124, by, cap, cap, "P", "刹", !!keys.p);
      this.text("后腿", 20, y + 70, { size: 8, weight: 600, color: C.dim2 });
      this.text("滑行腿", 92, y + 70, { size: 8, weight: 600, color: C.dim2 });

      this.line(170, y + 12, 170, H - 8, C.line2, 1);
      this.text("AIM / 瞄准", 188, y + 14, {
        size: 8,
        weight: 800,
        color: C.dim,
      });
      this.keycap(188, by, cap, cap, "A", "左", !!keys.a);
      this.keycap(220, by, cap, cap, "D", "右", !!keys.d);
      this.text("修剪线路", 188, y + 70, {
        size: 8,
        weight: 600,
        color: C.dim2,
      });

      this.line(292, y + 12, 292, H - 8, C.line2, 1);
      this.text("RELEASE", 310, y + 14, {
        size: 8,
        weight: 800,
        color: C.dim,
      });
      this.keycap(310, by, 150, cap, "SPACE", "出手 / RELEASE", !!keys.space, true);
      this.text("Q 只有一次；出手前收好后腿", 310, y + 70, {
        size: 8,
        weight: 600,
        color: C.dim2,
      });

      this.line(494, y + 12, 494, H - 8, C.line2, 1);
      this.text("ON DECK / 队友", 512, y + 14, {
        size: 8,
        weight: 800,
        color: C.dim,
      });
      this.keycap(512, by, cap, cap, "F", null, !!keys.f);
      this.text("P2 力度", 546, by + 18, {
        size: 9,
        weight: 700,
        color: C.dim,
      });
      this.keycap(626, by, cap, cap, "J", null, !!keys.j);
      this.keycap(658, by, cap, cap, "L", null, !!keys.l);
      this.text("P3 路线", 694, by + 18, {
        size: 9,
        weight: 700,
        color: C.dim,
      });

      this.text("O 前伸 → Q 蹬一次 → W 收后腿 → P 刹车", 512, y + 70, {
        size: 8,
        weight: 500,
        color: C.dim2,
      });

      this.text("按住 A / D 微调目标。", 824, y + 38, {
        size: 9,
        weight: 500,
        color: C.dim,
      });
      this.text("出手后：F 刷力度 · J/L 刷路线。", 824, y + 58, {
        size: 9,
        weight: 500,
        color: C.dim,
      });
    }

    drawDeliveryPanel(game) {
      this.drawPanelBase();
      const rig = game.delivery;
      const px = PANEL_X + 24;
      this.text("SKIP'S BROOM / 目标", px, 102, {
        size: 8,
        weight: 800,
        color: C.dim,
      });
      this.text(`STONE ${game.shotIndex + 1} OF 3`, px, 126, {
        size: 22,
        weight: 900,
        font: F.display,
      });
      const side =
        Math.abs(game.target.x) < 0.04
          ? "CENTER"
          : game.target.x > 0
          ? `${game.target.x.toFixed(2)} R`
          : `${Math.abs(game.target.x).toFixed(2)} L`;
      this.text(
        `DEPTH ${game.target.y.toFixed(2)} m  ·  ${side}`,
        px,
        147,
        { size: 9, weight: 600, font: F.mono, color: C.dim }
      );

      this.drawMiniMap(game, {
        x: PANEL_X + 24,
        y: 170,
        w: PANEL_W - 48,
        h: 316,
        mode: "delivery",
      });

      this.line(px, 508, W - 24, 508, C.line2, 1);
      const est = rig.estimateRange();
      this.text("PROJECTED WEIGHT", px, 534, {
        size: 8,
        weight: 800,
        color: C.dim,
      });
      this.text(`${est.toFixed(2)} m`, px, 568, {
        size: 34,
        weight: 900,
        font: F.display,
      });
      this.text(`TARGET ${game.target.y.toFixed(2)} m`, W - 24, 566, {
        size: 8,
        weight: 600,
        font: F.mono,
        color: C.dim,
        align: "right",
      });
      const weightDiff = est - game.target.y;
      const weightTip =
        Math.abs(weightDiff) < 0.22
          ? "ON THE MONEY"
          : weightDiff > 0
          ? `HEAVY +${weightDiff.toFixed(1)} m`
          : `SHORT ${Math.abs(weightDiff).toFixed(1)} m`;
      this.text(weightTip, W - 24, 548, {
        size: 8,
        weight: 800,
        color: Math.abs(weightDiff) < 0.22 ? C.ink : C.dim,
        align: "right",
      });
      // range vs target band
      const barY = 588;
      this.rect(px, barY, PANEL_W - 48, 5, "rgba(243,240,231,0.13)", null);
      const targetU = clamp((game.target.y - 28) / 16, 0, 1);
      const bandW = (0.35 / 16) * (PANEL_W - 48);
      this.rect(px + targetU * (PANEL_W - 48) - bandW / 2, barY - 4, bandW, 13, "rgba(243,240,231,0.18)", null);
      this.line(px + targetU * (PANEL_W - 48), barY - 4, px + targetU * (PANEL_W - 48), barY + 9, C.ink, 1.5);
      this.text("28", px, barY + 20, { size: 7, color: C.dim2, font: F.mono });
      this.text("44 m", W - 24, barY + 20, {
        size: 7,
        color: C.dim2,
        font: F.mono,
        align: "right",
      });

      this.line(px, 626, W - 24, 626, C.line2, 1);
      const aimDeg = (rig.aim * 0.082 * 180) / Math.PI;
      this.text("LINE / 瞄准", px, 652, {
        size: 8,
        weight: 800,
        color: C.dim,
      });
      this.text(`${aimDeg >= 0 ? "+" : ""}${aimDeg.toFixed(1)}°`, px, 682, {
        size: 26,
        weight: 900,
        font: F.display,
      });
      this.text(rig.aim > 0.05 ? "RIGHT" : rig.aim < -0.05 ? "LEFT" : "CENTER", W - 24, 680, {
        size: 8,
        weight: 700,
        color: C.dim,
        align: "right",
      });
      const gaugeX = px;
      const gaugeW = PANEL_W - 48;
      this.line(gaugeX, 700, gaugeX + gaugeW, 700, C.line, 1);
      for (let i = 0; i <= 10; i++) {
        this.line(
          gaugeX + (i / 10) * gaugeW,
          696,
          gaugeX + (i / 10) * gaugeW,
          704,
          C.dim2,
          1
        );
      }
      this.circle(gaugeX + ((rig.aim + 1) / 2) * gaugeW, 700, 4, C.ink, C.paper, 1);

      this.text("CURL", px, 742, { size: 8, weight: 800, color: C.dim });
      const curlCx = px + 60;
      this.arrow(
        curlCx + (game.spinSign > 0 ? 28 : -28),
        774,
        curlCx + (game.spinSign > 0 ? -28 : 28),
        774,
        C.ink,
        1.8,
        7
      );
      this.text(game.spinSign > 0 ? "LEFT" : "RIGHT", px + 108, 779, {
        size: 14,
        weight: 800,
      });
      this.text("FCV1 ICE MODEL", px, 848, {
        size: 7,
        weight: 600,
        color: C.dim2,
      });
      this.text("DIGITAL CURLING", W - 24, 848, {
        size: 7,
        weight: 600,
        color: C.dim2,
        align: "right",
      });
    }

    // ---------------------------------------------------------------- athlete
    drawAthlete(pose, game, camX) {
      const ctx = this.ctx;
      const rig = game.delivery;
      const t = game.time;
      const l = pose.legs[0];
      const r = pose.legs[1];

      ctx.save();
      ctx.translate(camX, 0);
      if (pose.fallen) {
        const a = Math.min(1.42, pose.fallAngle);
        ctx.translate(pose.pelvis.x, pose.pelvis.y);
        ctx.rotate(a);
        ctx.translate(-pose.pelvis.x, -pose.pelvis.y);
      }

      // shadow
      ctx.save();
      ctx.globalAlpha = 0.42;
      ctx.fillStyle = "#000";
      if (!pose.fallen) {
        ctx.beginPath();
        ctx.ellipse(l.foot.x, 801, 34, 7, 0, 0, TAU);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(r.foot.x, 801, 34, 7, 0, 0, TAU);
        ctx.fill();
      }
      ctx.restore();

      const ink = C.ink;
      const paper = C.paper;

      const strokeLimb = (a, b, width) => {
        ctx.save();
        ctx.strokeStyle = ink;
        ctx.lineWidth = width;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
        ctx.restore();
      };

      const joint = (p, r2) => {
        this.circle(p.x, p.y, r2 || 5.5, paper, ink, 1.4);
        this.circle(p.x, p.y, 1.8, ink, null);
      };

      const shoe = (leg, front) => {
        const f = leg.foot;
        ctx.save();
        ctx.translate(f.x, f.y + 5);
        this.roundRect(-24, -8, 46, 16, 5, ink, null);
        // sole
        this.line(-21, 7, 20, 7, paper, 2);
        if (leg.side === "R") {
          this.line(-20, 8.5, 20, 8.5, paper, 1);
          this.text("SLIDER", 0, 1, {
            size: 5,
            weight: 800,
            font: F.mono,
            color: paper,
            align: "center",
          });
        } else {
          this.line(-16, 2, 12, 2, paper, 1);
          this.line(-16, 0, 12, 0, paper, 1);
        }
        // toe cap
        this.line(18, -6, 18, 5, paper, 1.4);
        ctx.restore();
      };

      // back leg (left)
      ctx.save();
      ctx.globalAlpha = 0.94;
      strokeLimb(pose.pelvis, l.knee, 19);
      strokeLimb(l.knee, { x: l.foot.x, y: l.foot.y + 3 }, 17);
      joint(l.knee, 5.2);
      shoe(l, false);
      ctx.restore();

      // back arm
      ctx.save();
      ctx.globalAlpha = 0.9;
      strokeLimb(pose.shoulder, pose.backElbow, 10);
      strokeLimb(pose.backElbow, pose.backHand, 9);
      this.circle(pose.backHand.x, pose.backHand.y, 5, paper, ink, 1.2);
      ctx.restore();

      // torso
      ctx.save();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 42;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(pose.pelvis.x, pose.pelvis.y - 4);
      ctx.lineTo(pose.shoulder.x, pose.shoulder.y + 9);
      ctx.stroke();
      // collar / jersey details
      this.line(
        pose.shoulder.x - 15,
        pose.shoulder.y + 8,
        pose.shoulder.x + 15,
        pose.shoulder.y + 8,
        paper,
        2
      );
      this.text("17", pose.pelvis.x + 36, pose.pelvis.y - 50, {
        size: 22,
        weight: 900,
        font: F.display,
        color: paper,
        align: "center",
      });
      this.line(pose.pelvis.x - 26, pose.pelvis.y - 8, pose.pelvis.x + 26, pose.pelvis.y - 8, paper, 2);
      ctx.restore();

      // front leg (right)
      strokeLimb(pose.pelvis, r.knee, 20);
      strokeLimb(r.knee, { x: r.foot.x, y: r.foot.y + 3 }, 18);
      joint(r.knee, 5.6);
      shoe(r, true);

      // head
      const head = pose.head;
      ctx.save();
      this.circle(head.x, head.y, 25, ink, null);
      ctx.beginPath();
      ctx.arc(head.x, head.y, 25, Math.PI, TAU);
      ctx.clip();
      ctx.fillStyle = paper;
      ctx.fillRect(head.x - 26, head.y - 26, 52, 16);
      ctx.restore();
      this.line(head.x - 20, head.y - 9, head.x + 20, head.y - 9, paper, 2);
      this.circle(head.x + 10, head.y + 3, 3.2, paper, null);
      // ear
      this.circle(head.x - 18, head.y + 5, 4, paper, null);
      // beanie little pom
      this.circle(head.x - 12, head.y - 24, 4, ink, paper, 1);

      // front arm to the stone
      strokeLimb(pose.shoulder, pose.elbow, 12);
      strokeLimb(pose.elbow, pose.hand, 11);
      this.circle(pose.elbow.x, pose.elbow.y, 4.4, paper, ink, 1.2);
      this.circle(pose.hand.x, pose.hand.y, 6, ink, paper, 1.4);

      // stone
      const st = pose.stone;
      ctx.save();
      ctx.globalAlpha = pose.fallen ? 0.7 : 1;
      this.circle(st.x, st.y + 5, 20, "rgba(0,0,0,0.6)", null);
      this.circle(st.x, st.y, 19, paper, null);
      this.circle(st.x, st.y, 15.5, paper, C.ink, 2.2);
      this.circle(st.x, st.y, 11.5, "transparent", "rgba(5,5,5,0.45)", 1);
      // handle
      ctx.beginPath();
      ctx.strokeStyle = C.ink;
      ctx.lineWidth = 2.4;
      ctx.arc(st.x, st.y - 3, 6.5, Math.PI * 1.06, Math.PI * 1.94);
      ctx.stroke();
      this.line(st.x - 6, st.y + 2, st.x - 3, st.y + 6, C.ink, 2);
      this.line(st.x + 6, st.y + 2, st.x + 3, st.y + 6, C.ink, 2);
      ctx.restore();

      // foot push feedback
      for (const leg of [l, r]) {
        if (leg.push > 0.12) {
          const f = leg.foot;
          const dir = leg.side === "L" ? 1 : -1;
          ctx.save();
          ctx.globalAlpha = leg.push * 0.8;
          for (let i = 0; i < 3; i++) {
            this.line(
              f.x - 26 - i * 8,
              f.y - 2 + i * 5,
              f.x - 48 - i * 8,
              f.y - 6 + i * 5,
              C.ink,
              1.4
            );
          }
          ctx.restore();
        }
      }

      // spray
      ctx.save();
      for (const s of pose.spray) {
        ctx.globalAlpha = clamp(s.life * 2.2, 0, 0.9);
        ctx.fillStyle = C.ink;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.size, 0, TAU);
        ctx.fill();
      }
      ctx.restore();

      // aim dial above the head
      if (!pose.fallen) {
        const ax = head.x;
        const ay = head.y - 62;
        const width = 124;
        ctx.save();
        ctx.globalAlpha = 0.9;
        this.line(ax - width / 2, ay, ax + width / 2, ay, C.dim2, 1);
        for (let i = 0; i <= 8; i++) {
          const xx = ax - width / 2 + (i / 8) * width;
          this.line(xx, ay - 3, xx, ay + 3, i === 4 ? C.ink : C.dim2, i === 4 ? 1.6 : 1);
        }
        const nx = ax + (pose.aim || 0) * (width / 2);
        this.arrow(nx, ay + 14, nx, ay + 1, C.ink, 1.4, 6);
        const aimDeg = ((pose.aim || 0) * 0.082 * 180) / Math.PI;
        this.text("AIM", ax, ay - 12, {
          size: 7,
          weight: 800,
          color: C.dim,
          align: "center",
        });
        this.text(`${aimDeg >= 0 ? "+" : ""}${aimDeg.toFixed(1)}°`, ax + width / 2 + 10, ay + 4, {
          size: 8,
          weight: 700,
          font: F.mono,
          color: C.ink,
        });
        ctx.restore();
      }

      // a little speed halo
      if (rig.vx > 280 && !pose.fallen) {
        ctx.save();
        ctx.globalAlpha = 0.18;
        for (let i = 0; i < 4; i++) {
          const yy = pose.pelvis.y - 70 + i * 36;
          const xx = pose.pelvis.x - 70 - ((t * 120 + i * 17) % 40);
          this.line(xx, yy, xx + 20, yy, C.ink, 1);
        }
        ctx.restore();
      }

      ctx.restore();
    }

    // ---------------------------------------------------------------- panel / map
    drawPanelBase() {
      this.rect(PANEL_X, HEADER, PANEL_W, H - HEADER, "rgba(8,8,8,0.98)", null);
      this.line(PANEL_X, HEADER, PANEL_X, H, C.line, 1);
    }

    drawMiniMap(game, box) {
      const ctx = this.ctx;
      const x = box.x;
      const y = box.y;
      const w = box.w;
      const h = box.h;
      const padX = 24;
      const padY = 20;
      const sx0 = x + padX;
      const sx1 = x + w - padX;
      const sy0 = y + h - padY;
      const sy1 = y + padY;
      const mapX = (wx) =>
        sx0 + ((wx + P.DIMS.sheetHalfWidth) / (P.DIMS.sheetHalfWidth * 2)) * (sx1 - sx0);
      const mapY = (wy) => sy0 - (wy / 43.892) * (sy0 - sy1);
      const xs = (sx1 - sx0) / (P.DIMS.sheetHalfWidth * 2);
      const ys = (sy0 - sy1) / 43.892;

      this.rect(x, y, w, h, "rgba(243,240,231,0.02)", C.line2, 1);
      this.spaced("SHEET MAP", x + 12, y + 13, 1.2, {
        size: 7,
        weight: 700,
        color: C.dim2,
      });

      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y + 18, w, h - 24);
      ctx.clip();

      // sheet
      this.rect(sx0, sy1, sx1 - sx0, sy0 - sy1, "rgba(243,240,231,0.035)", C.line, 1);
      this.line(mapX(0), sy0, mapX(0), sy1, C.line2, 1);
      // hog
      ctx.setLineDash([3, 5]);
      this.line(sx0, mapY(P.DIMS.hogLineY), sx1, mapY(P.DIMS.hogLineY), C.dim2, 1);
      ctx.setLineDash([]);
      this.text("HOG", sx1 + 3, mapY(P.DIMS.hogLineY) + 3, {
        size: 6,
        color: C.dim2,
        font: F.mono,
        align: "right",
      });
      this.line(sx0, mapY(P.DIMS.teeLineY), sx1, mapY(P.DIMS.teeLineY), C.line2, 1);
      this.line(sx0, mapY(P.DIMS.backLineY), sx1, mapY(P.DIMS.backLineY), C.line2, 1);
      // house
      const cx = mapX(0);
      const cy = mapY(P.DIMS.teeLineY);
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.ellipse(cx, cy, P.DIMS.rings[i] * xs, P.DIMS.rings[i] * ys, 0, 0, TAU);
        ctx.strokeStyle = i === 0 ? C.dim : C.dim2;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      // target
      const tx = mapX(game.target.x);
      const ty = mapY(game.target.y);
      this.circle(tx, ty, 3, C.ink, null);
      this.line(tx - 7, ty, tx - 3, ty, C.ink, 1);
      this.line(tx + 3, ty, tx + 7, ty, C.ink, 1);
      this.line(tx, ty - 7, tx, ty - 3, C.ink, 1);
      this.line(tx, ty + 3, tx, ty + 7, C.ink, 1);

      // paths
      const projection =
        box.mode === "delivery" ? game.deliveryProjection : game.sweepProjection;
      if (projection && projection.length > 1) {
        ctx.save();
        ctx.setLineDash([2, 3]);
        ctx.strokeStyle = "rgba(243,240,231,0.68)";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        projection.forEach((p, i) => {
          const px = mapX(p.x);
          const py = mapY(p.y);
          i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
        });
        ctx.stroke();
        ctx.restore();
        const end = projection[projection.length - 1];
        this.circle(mapX(end.x), mapY(end.y), 3, C.ink, C.paper, 1);
      }

      // actual trail during sweep
      if (box.mode !== "delivery" && game.trail && game.trail.length > 1) {
        ctx.save();
        ctx.strokeStyle = "rgba(243,240,231,0.8)";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        game.trail.forEach((p, i) => {
          const px = mapX(p.x);
          const py = mapY(p.y);
          i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
        });
        ctx.stroke();
        ctx.restore();
      }

      // stones
      if (box.mode === "delivery") {
        this.circle(mapX(0), mapY(0), 3, C.ink, C.paper, 0.8);
      }
      if (game.stone) {
        this.circle(mapX(game.stone.x), mapY(game.stone.y), 3.5, C.ink, C.paper, 0.8);
        this.circle(mapX(game.stone.x), mapY(game.stone.y), 1.2, C.paper, null);
      }
      ctx.restore();

      this.text("HACK", sx0, y + h - 6, {
        size: 6,
        weight: 600,
        color: C.dim2,
        font: F.mono,
      });
      this.text("HOUSE", sx1, y + h - 6, {
        size: 6,
        weight: 600,
        color: C.dim2,
        font: F.mono,
        align: "right",
      });
      this.text("TARGET", mapX(game.target.x) + 6, mapY(game.target.y) + 3, {
        size: 6,
        weight: 700,
        color: C.ink,
        font: F.mono,
      });
    }

    // ---------------------------------------------------------------- sweep
    drawSweep(game) {
      this.drawSweepScene(game, { frozen: false, hud: true });
    }

    drawSweepScene(game, opts) {
      const o = opts || {};
      const ctx = this.ctx;
      const stone = game.stone;
      // Zoom out gently near the house so the stone and the rings share the frame.
      const zoomT = stone ? clamp((stone.y - 32) / 4, 0, 1) : 0;
      const scale = lerp(136, 106, easeOut(zoomT));
      const originX = STAGE_W / 2;
      const originY = 470;
      const camY = clamp(
        game.cameraY == null ? (stone ? stone.y + 1.75 : 2) : game.cameraY,
        1.8,
        38.4
      );
      const sx = (wx) => originX + wx * scale;
      const sy = (wy) => originY - (wy - camY) * scale;
      const halfSheet = P.DIMS.sheetHalfWidth * scale;

      ctx.save();
      ctx.beginPath();
      ctx.rect(0, HEADER, STAGE_W, H - HEADER);
      ctx.clip();

      this.rect(0, HEADER, STAGE_W, H - HEADER, C.paper, null);

      // side-margin typography
      ctx.save();
      ctx.translate(66, 690);
      ctx.rotate(-Math.PI / 2);
      this.text("THE SHEET / 44 M", 0, 0, {
        size: 10,
        weight: 700,
        color: "rgba(243,240,231,0.2)",
      });
      ctx.restore();
      ctx.save();
      ctx.translate(1040, 152);
      ctx.rotate(Math.PI / 2);
      this.text("HOUSE AHEAD", 0, 0, {
        size: 9,
        weight: 700,
        color: "rgba(243,240,231,0.17)",
      });
      ctx.restore();
      this.text("04", 30, 890, {
        size: 120,
        weight: 900,
        font: F.display,
        color: "rgba(243,240,231,0.04)",
      });

      // sheet
      const boardL = sx(-P.DIMS.sheetHalfWidth);
      const boardR = sx(P.DIMS.sheetHalfWidth);
      const sheetGrad = ctx.createLinearGradient(boardL, 0, boardR, 0);
      sheetGrad.addColorStop(0, "#0c0c0c");
      sheetGrad.addColorStop(0.5, "#131313");
      sheetGrad.addColorStop(1, "#0c0c0c");
      ctx.fillStyle = sheetGrad;
      ctx.fillRect(boardL, HEADER, boardR - boardL, H - HEADER);

      // pebble texture
      ctx.save();
      for (const p of this.pebbles) {
        const py = sy(p.y);
        if (py < HEADER - 4 || py > H + 4) continue;
        ctx.globalAlpha = p.a;
        ctx.fillStyle = C.ink;
        ctx.beginPath();
        ctx.arc(sx(p.x), py, p.r, 0, TAU);
        ctx.fill();
      }
      ctx.restore();

      // side boards
      this.line(boardL, HEADER, boardL, H, C.ink, 2.2);
      this.line(boardR, HEADER, boardR, H, C.ink, 2.2);
      this.line(boardL + 4, HEADER, boardL + 4, H, "rgba(243,240,231,0.12)", 1);
      this.line(boardR - 4, HEADER, boardR - 4, H, "rgba(243,240,231,0.12)", 1);

      // shouted encouragement in the margins
      const sweepingNow =
        game.sweep.depth > 0.08 || game.sweep.line > 0.08;
      if (sweepingNow && !o.frozen) {
        const pulse = 0.06 + Math.abs(Math.sin(game.time * 5)) * 0.06;
        ctx.save();
        ctx.globalAlpha = pulse;
        this.text("HURRY", 26, 300, {
          size: 72,
          weight: 900,
          font: F.display,
          color: C.ink,
        });
        this.text("HARD", 1018, 720, {
          size: 72,
          weight: 900,
          font: F.display,
          color: C.ink,
          align: "right",
        });
        ctx.restore();
      }

      // length ticks on left board
      for (let d = 0; d <= 44; d++) {
        const py = sy(d);
        if (py < HEADER - 10 || py > H + 10) continue;
        const major = d % 2 === 0;
        this.line(boardL - (major ? 12 : 6), py, boardL, py, C.dim, 1);
        if (d % 6 === 0) {
          this.text(String(d), boardL - 18, py + 3, {
            size: 7,
            weight: 600,
            color: C.dim2,
            font: F.mono,
            align: "right",
          });
          this.text("M", boardL - 18, py + 12, {
            size: 5,
            weight: 600,
            color: C.dim2,
            align: "right",
          });
        }
      }

      // centre line
      ctx.save();
      ctx.setLineDash([4, 10]);
      this.line(sx(0), HEADER, sx(0), H, "rgba(243,240,231,0.13)", 1);
      ctx.restore();

      // hog / tee / back lines
      this.line(boardL, sy(P.DIMS.hogLineY), boardR, sy(P.DIMS.hogLineY), C.ink, 1.8);
      this.text("HOG", boardR - 10, sy(P.DIMS.hogLineY) - 8, {
        size: 8,
        weight: 800,
        color: C.ink,
        align: "right",
      });
      this.text("32.00 M", boardR - 10, sy(P.DIMS.hogLineY) + 14, {
        size: 7,
        weight: 500,
        color: C.dim,
        font: F.mono,
        align: "right",
      });
      this.line(boardL, sy(P.DIMS.teeLineY), boardR, sy(P.DIMS.teeLineY), C.line, 1);
      this.line(boardL, sy(P.DIMS.backLineY), boardR, sy(P.DIMS.backLineY), C.line2, 1);

      // house
      const hx = sx(0);
      const hy = sy(P.DIMS.teeLineY);
      ctx.save();
      for (let i = 0; i < 3; i++) {
        const rr = P.DIMS.rings[i] * scale;
        ctx.beginPath();
        ctx.arc(hx, hy, rr, 0, TAU);
        if (i === 0) {
          ctx.fillStyle = "rgba(243,240,231,0.025)";
          ctx.fill();
        }
        ctx.strokeStyle = i === 0 ? C.ink : "rgba(243,240,231,0.52)";
        ctx.lineWidth = i === 0 ? 2 : 1.2;
        ctx.stroke();
      }
      this.circle(hx, hy, 3.4, C.ink, null);
      this.line(hx - 230, hy, hx + 230, hy, "rgba(243,240,231,0.14)", 1);
      ctx.restore();

      // target broom
      const tx = sx(game.target.x);
      const ty = sy(game.target.y);
      const targetVisible = ty > HEADER - 40 && ty < H + 40;
      if (targetVisible) {
        ctx.save();
        ctx.globalAlpha = 0.95;
        ctx.setLineDash([3, 4]);
        this.circle(tx, ty, 36, "transparent", C.ink, 1.2);
        ctx.setLineDash([]);
        this.line(tx - 44, ty, tx - 9, ty, C.ink, 1.2);
        this.line(tx + 9, ty, tx + 44, ty, C.ink, 1.2);
        this.line(tx, ty - 44, tx, ty - 9, C.ink, 1.2);
        this.line(tx, ty + 9, tx, ty + 44, C.ink, 1.2);
        this.circle(tx, ty, 3, C.ink, null);
        this.text("SKIP'S BROOM", tx + 42, ty - 20, {
          size: 8,
          weight: 800,
          color: C.ink,
        });
        this.text("目标", tx + 42, ty - 8, {
          size: 8,
          weight: 600,
          color: C.dim,
        });
        ctx.restore();
      } else {
        // target pointer at top
        const px = clamp(tx, boardL + 60, boardR - 60);
        this.text("TARGET", px, 128, {
          size: 8,
          weight: 800,
          color: C.ink,
          align: "center",
        });
        this.arrow(px, 172, px, 144, C.ink, 1.4, 7);
        const dy = Math.abs(game.target.y - (stone ? stone.y : 0));
        this.text(`${dy.toFixed(1)} m`, px, 190, {
          size: 9,
          weight: 700,
          font: F.mono,
          color: C.dim,
          align: "center",
        });
      }

      // trail
      if (game.trail && game.trail.length > 1) {
        ctx.save();
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        for (let i = 1; i < game.trail.length; i++) {
          const a = i / game.trail.length;
          const p0 = game.trail[i - 1];
          const p1 = game.trail[i];
          ctx.globalAlpha = 0.08 + a * 0.38;
          ctx.strokeStyle = C.ink;
          ctx.lineWidth = 1.2 + a * 1.6;
          ctx.beginPath();
          ctx.moveTo(sx(p0.x), sy(p0.y));
          ctx.lineTo(sx(p1.x), sy(p1.y));
          ctx.stroke();
        }
        ctx.restore();
      }

      // projected stop (no more sweeping)
      if (!o.frozen && game.sweepProjection && game.sweepProjection.length > 2) {
        ctx.save();
        ctx.setLineDash([2, 7]);
        ctx.strokeStyle = "rgba(243,240,231,0.32)";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        game.sweepProjection.forEach((p, i) => {
          const px = sx(p.x);
          const py = sy(p.y);
          i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
        });
        ctx.stroke();
        ctx.setLineDash([]);
        const end = game.sweepProjection[game.sweepProjection.length - 1];
        const ex = sx(end.x);
        const ey = sy(end.y);
        this.line(ex - 5, ey - 5, ex + 5, ey + 5, C.ink, 1);
        this.line(ex + 5, ey - 5, ex - 5, ey + 5, C.ink, 1);
        this.text("NATURAL STOP", ex + 9, ey - 5, {
          size: 6,
          weight: 600,
          color: C.dim,
          font: F.mono,
        });
        ctx.restore();
      }

      // sweepers
      if (stone) {
        const stoneX = sx(stone.x);
        const stoneY = sy(stone.y);
        const sweep = game.sweep;
        const swScale = scale / 136;
        this.drawTopSweeper(
          stoneX - 78 * swScale,
          stoneY - 48 * swScale,
          "L",
          sweep.depth,
          sweep.depthHeld,
          game.time,
          "F"
        );
        this.drawTopSweeper(
          stoneX + 78 * swScale,
          stoneY - 48 * swScale,
          "R",
          sweep.line,
          sweep.lineHeldLeft || sweep.lineHeldRight,
          game.time,
          sweep.lineHeldLeft ? "J" : "L"
        );
        this.drawTopStone(stoneX, stoneY, 20 * (scale / 136), stone);
        if (sweep.sync && !o.frozen) {
          this.roundRect(stoneX - 42, stoneY - 58, 84, 22, 11, C.ink, null);
          this.text("SYNC +", stoneX, stoneY - 43, {
            size: 9,
            weight: 900,
            font: F.mono,
            color: C.black,
            align: "center",
          });
        }
      }

      // camera / side info
      this.text("LIVE ICE / FCV1", 24, 846, {
        size: 7,
        weight: 600,
        color: C.dim2,
      });

      // top status
      this.roundRect(24, 92, 170, 32, 2, "rgba(8,8,8,0.84)", C.line, 1);
      this.text(`STONE ${game.shotIndex + 1} / 3`, 38, 112, {
        size: 10,
        weight: 800,
        font: F.mono,
      });
      this.text("SWEEP / 刷冰", STAGE_W - 26, 112, {
        size: 10,
        weight: 800,
        color: C.dim,
        align: "right",
      });

      if (!o.frozen && o.hud !== false) {
        this.drawSweepHud(game);
      }

      if (o.frozen) {
        ctx.save();
        ctx.globalAlpha = 0.36;
        ctx.fillStyle = C.paper;
        ctx.fillRect(0, HEADER, STAGE_W, H - HEADER);
        ctx.restore();
      }

      ctx.restore();

      if (!o.frozen && o.hud !== false) {
        this.drawSweepPanel(game);
      }
    }

    drawTopSweeper(x, y, side, intensity, held, t, keyLabel) {
      const active = held && intensity > 0.02;
      const dir = side === "L" ? 1 : -1;
      const bob = Math.sin(t * 4.5 + (side === "L" ? 0 : 1.4)) * 1.2;
      const scrub = active ? Math.sin(t * 30 + (side === "L" ? 0 : 2.2)) * 13 * intensity : 0;

      this.ctx.save();
      // shadow
      this.ctx.globalAlpha = 0.4;
      this.ctx.fillStyle = C.black;
      this.ctx.beginPath();
      this.ctx.ellipse(x, y + 20, 24, 7, 0, 0, TAU);
      this.ctx.fill();
      this.ctx.globalAlpha = 1;

      const ink = C.ink;
      const strike = (x1, y1, x2, y2, w) => {
        this.ctx.strokeStyle = ink;
        this.ctx.lineWidth = w;
        this.ctx.lineCap = "round";
        this.ctx.beginPath();
        this.ctx.moveTo(x1, y1);
        this.ctx.lineTo(x2, y2);
        this.ctx.stroke();
      };

      // trailing legs
      strike(x - 5, y + 6, x - 10, y + 20, 4.6);
      strike(x + 5, y + 6, x + 9, y + 20, 4.6);
      this.circle(x - 10, y + 20, 2.4, ink, null);
      this.circle(x + 9, y + 20, 2.4, ink, null);

      // torso and shoulders
      strike(x, y - 2, x, y + 9, 12);
      strike(x - 7, y + 1, x + 7, y + 1, 6);
      // arms to broom
      const handX = x + dir * 7 + scrub * 0.28;
      const handY = y + 9;
      strike(x - 7, y + 1, handX, handY, 3.2);
      strike(x + 7, y + 1, handX + dir * 3, handY + 3, 3.2);
      this.circle(handX, handY, 2.3, C.paper, ink, 1);

      // head with a beanie
      this.circle(x, y - 12 + bob, 6.4, ink, null);
      this.ctx.save();
      this.ctx.beginPath();
      this.ctx.arc(x, y - 12 + bob, 6.4, Math.PI, TAU);
      this.ctx.clip();
      this.ctx.fillStyle = C.paper;
      this.ctx.fillRect(x - 8, y - 20 + bob, 16, 4);
      this.ctx.restore();

      // broom
      const bx = handX + dir * 8 + scrub;
      const by = y + 36;
      this.ctx.strokeStyle = ink;
      this.ctx.lineWidth = 2.2;
      this.ctx.beginPath();
      this.ctx.moveTo(handX, handY);
      this.ctx.lineTo(bx, by);
      this.ctx.stroke();
      this.ctx.save();
      this.ctx.translate(bx, by);
      this.ctx.rotate(dir * -0.2);
      this.roundRect(-12, -3, 24, 6, 2, ink, null);
      for (let i = -10; i <= 10; i += 4) {
        this.line(i, 2, i + dir * 3, 12, ink, 1);
      }
      this.ctx.restore();

      if (active) {
        this.ctx.globalAlpha = 0.55 * intensity;
        for (let i = 0; i < 7; i++) {
          const a = t * 10 + i * 1.9;
          const px = bx + Math.cos(a) * (13 + (i % 3) * 6);
          const py = by + 10 + Math.sin(a * 1.7) * 8;
          this.circle(px, py, 1 + (i % 2) * 0.7, C.ink, null);
        }
        this.ctx.globalAlpha = 0.5;
        this.ctx.setLineDash([2, 4]);
        this.line(x, y - 24, bx, by - 8, C.ink, 1);
        this.ctx.setLineDash([]);
      }
      this.ctx.restore();

      this.text("P" + (side === "L" ? "2" : "3"), x - 18, y + 20, {
        size: 7,
        weight: 800,
        font: F.mono,
        color: active ? C.ink : C.dim2,
        align: "right",
      });
      this.keycap(x - 13, y + 33, 26, 18, keyLabel, null, active);
    }

    drawTopStone(x, y, r, stone) {
      const ctx = this.ctx;
      const speed = P.stoneSpeed(stone);
      const ang = Math.atan2(stone.vy, stone.vx);

      // speed streaks behind
      if (speed > 0.15) {
        ctx.save();
        ctx.globalAlpha = 0.3;
        for (let i = 0; i < 4; i++) {
          const off = (i - 1.5) * 8;
          const px = x - Math.cos(ang) * (r + 18 + i * 9) + Math.sin(ang) * off;
          const py = y - Math.sin(ang) * (r + 18 + i * 9) - Math.cos(ang) * off;
          this.line(
            px,
            py,
            px - Math.cos(ang) * (11 + i * 5),
            py - Math.sin(ang) * (11 + i * 5),
            C.ink,
            1
          );
        }
        ctx.restore();
      }

      // glow
      ctx.save();
      const glow = ctx.createRadialGradient(x, y, r * 0.85, x, y, r * 2.5);
      glow.addColorStop(0, "rgba(243,240,231,0.14)");
      glow.addColorStop(1, "rgba(243,240,231,0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x, y, r * 2.5, 0, TAU);
      ctx.fill();
      ctx.restore();

      this.circle(x, y + 5, r + 2, "rgba(0,0,0,0.6)", null);
      this.circle(x, y, r, "#0b0b0b", C.ink, 2.4);
      this.circle(x, y, r * 0.76, "#181818", "rgba(243,240,231,0.4)", 1);
      this.circle(x, y, r * 0.24, "transparent", "rgba(243,240,231,0.55)", 1);
      this.circle(x, y, 2.2, C.ink, null);

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(stone.angle || 0);
      // A top-down curling handle: a short rotating grip bar.
      this.roundRect(-r * 0.34, -r * 0.58, r * 0.68, r * 0.18, r * 0.09, C.ink, null);
      this.line(-r * 0.32, -r * 0.4, -r * 0.2, -r * 0.1, C.ink, 2);
      this.line(r * 0.32, -r * 0.4, r * 0.2, -r * 0.1, C.ink, 2);
      this.circle(0, 0, r * 0.08, C.ink, null);
      // tiny rotation marks on the rim
      for (let i = 0; i < 6; i++) {
        ctx.save();
        ctx.rotate((i / 6) * TAU);
        this.line(0, -r - 2, 0, -r - 6, "rgba(243,240,231,0.55)", 1);
        ctx.restore();
      }
      ctx.restore();
    }

    drawSweepHud(game) {
      const s = game.sweep;
      const y = 780;
      const h = 108;
      const gap = 14;
      const leftX = 24;
      const w = (STAGE_W - 48 - gap) / 2;
      const rightX = leftX + w + gap;

      this.drawSweepPlate(leftX, y, w, h, {
        pid: "P2",
        title: "WEIGHT",
        cn: "力度",
        key: "F",
        active: s.depthHeld,
        intensity: s.depth,
        stamina: s.depthStamina,
        sub: "按住刷冰 · 把石头送远",
      });
      this.drawSweepPlate(rightX, y, w, h, {
        pid: "P3",
        title: "LINE",
        cn: "路线",
        key: s.lineHeldLeft ? "J" : s.lineHeldRight ? "L" : "J / L",
        active: s.lineHeldLeft || s.lineHeldRight,
        intensity: s.line,
        stamina: s.lineStamina,
        sub: s.lineHeldLeft ? "← 往左刷" : s.lineHeldRight ? "往右刷 →" : "按住 J 左 / L 右",
      });

      if (s.sync) {
        this.roundRect(STAGE_W / 2 - 50, y - 24, 100, 20, 10, C.ink, null);
        this.text("SYNC +", STAGE_W / 2, y - 10, {
          size: 8,
          weight: 900,
          font: F.mono,
          color: C.black,
          align: "center",
        });
      }
    }

    drawSweepPlate(x, y, w, h, o) {
      const active = o.active && o.stamina > 0.01;
      const fg = active ? C.black : C.ink;
      const bg = active ? C.ink : "rgba(8,8,8,0.9)";
      this.rect(x, y, w, h, bg, active ? C.ink : C.line, 1.3);
      this.text(o.pid, x + 18, y + 20, {
        size: 8,
        weight: 800,
        color: active ? "rgba(5,5,5,0.55)" : C.dim,
      });
      this.text(o.title, x + 18, y + 44, {
        size: 20,
        weight: 900,
        font: F.display,
        color: fg,
      });
      this.text(o.cn, x + 112, y + 44, {
        size: 11,
        weight: 600,
        color: active ? "rgba(5,5,5,0.6)" : C.dim,
      });
      this.keycap(x + w - 66, y + 14, 48, 34, o.key, null, active);

      this.text(o.sub, x + 18, y + 63, {
        size: 8,
        weight: 500,
        color: active ? "rgba(5,5,5,0.6)" : C.dim2,
      });

      // stamina
      const barX = x + 18;
      const barY = y + h - 22;
      const barW = w - 36;
      this.rect(barX, barY, barW, 7, active ? "rgba(5,5,5,0.18)" : "rgba(243,240,231,0.12)", null);
      const sw = barW * clamp(o.stamina, 0, 1);
      if (o.stamina <= 0.01) {
        this.hatch(barX, barY, barW, 7, 5, active ? C.black : C.ink, 0.45);
        this.text("GASSED", barX + barW, barY - 5, {
          size: 7,
          weight: 800,
          color: active ? "rgba(5,5,5,0.55)" : C.ink,
          align: "right",
        });
      } else {
        this.rect(barX, barY, sw, 7, fg, null);
        this.text(`${Math.round(o.stamina * 100)}%`, barX + barW, barY - 5, {
          size: 7,
          weight: 700,
          font: F.mono,
          color: active ? "rgba(5,5,5,0.55)" : C.dim,
          align: "right",
        });
      }
    }

    drawSweepPanel(game) {
      this.drawPanelBase();
      const px = PANEL_X + 24;
      const s = game.sweep;
      const stone = game.stone;
      const speed = stone ? P.stoneSpeed(stone) : 0;
      const toTarget = stone
        ? Math.hypot(stone.x - game.target.x, stone.y - game.target.y)
        : 0;

      this.text("SKIP'S BROOM / 目标", px, 102, {
        size: 8,
        weight: 800,
        color: C.dim,
      });
      this.text(`STONE ${game.shotIndex + 1} OF 3`, px, 126, {
        size: 22,
        weight: 900,
        font: F.display,
      });

      this.drawMiniMap(game, {
        x: px,
        y: 150,
        w: PANEL_W - 48,
        h: 304,
        mode: "sweep",
      });

      this.line(px, 476, W - 24, 476, C.line2, 1);
      this.text("STONE SPEED", px, 500, {
        size: 8,
        weight: 800,
        color: C.dim,
      });
      this.text(speed.toFixed(2), px, 542, {
        size: 42,
        weight: 900,
        font: F.display,
      });
      this.text("m/s", px + 100, 540, {
        size: 10,
        weight: 700,
        font: F.mono,
        color: C.dim,
      });
      this.text("TO TARGET", W - 24, 500, {
        size: 8,
        weight: 800,
        color: C.dim,
        align: "right",
      });
      this.text(P.formatDistance(toTarget), W - 24, 540, {
        size: 19,
        weight: 800,
        font: F.mono,
        align: "right",
      });
      this.text("STOP ESTIMATE", px, 572, {
        size: 8,
        weight: 800,
        color: C.dim,
      });
      const stopY = game.sweepPredictedStop
        ? game.sweepPredictedStop.y
        : stone
        ? stone.y
        : 0;
      this.text(`${stopY.toFixed(2)} m`, px, 596, {
        size: 18,
        weight: 800,
        font: F.mono,
      });
      this.text(`TARGET ${game.target.y.toFixed(2)} m`, W - 24, 594, {
        size: 8,
        weight: 600,
        font: F.mono,
        color: C.dim,
        align: "right",
      });
      const stopDiff = stopY - game.target.y;
      const stopTip =
        Math.abs(stopDiff) < 0.22
          ? "ON THE MONEY"
          : stopDiff > 0
          ? `HEAVY +${stopDiff.toFixed(1)} m`
          : `SHORT ${Math.abs(stopDiff).toFixed(1)} m`;
      this.text(stopTip, px, 612, {
        size: 8,
        weight: 800,
        color: Math.abs(stopDiff) < 0.22 ? C.ink : C.dim,
      });

      this.line(px, 626, W - 24, 626, C.line2, 1);
      this.text("CURL", px, 646, {
        size: 8,
        weight: 800,
        color: C.dim,
      });
      const curlSx = px + 56;
      this.arrow(
        curlSx + (game.spinSign > 0 ? 26 : -26),
        672,
        curlSx + (game.spinSign > 0 ? -26 : 26),
        672,
        C.ink,
        1.6,
        6
      );
      this.text(game.spinSign > 0 ? "LEFT" : "RIGHT", px + 94, 677, {
        size: 13,
        weight: 800,
      });

      this.text("SWEEP EFFECT", px, 710, {
        size: 8,
        weight: 800,
        color: C.dim,
      });
      const bars = [
        { label: "WEIGHT", v: s.depth, active: s.depthHeld, key: "F" },
        { label: "LINE", v: s.line, active: s.lineHeldLeft || s.lineHeldRight, key: "J/L" },
      ];
      bars.forEach((b, i) => {
        const yy = 730 + i * 34;
        this.text(b.key, px, yy + 8, {
          size: 8,
          weight: 700,
          font: F.mono,
          color: b.active ? C.ink : C.dim2,
        });
        this.text(b.label, px + 34, yy + 8, {
          size: 8,
          weight: 700,
          color: b.active ? C.ink : C.dim2,
        });
        this.rect(px + 116, yy + 2, 150, 6, "rgba(243,240,231,0.12)", null);
        this.rect(px + 116, yy + 2, 150 * clamp(b.v, 0, 1), 6, b.active ? C.ink : C.dim, null);
      });

      this.text("FCV1 ICE MODEL", px, 848, {
        size: 7,
        weight: 600,
        color: C.dim2,
      });
      this.text("DIGITAL CURLING", W - 24, 848, {
        size: 7,
        weight: 600,
        color: C.dim2,
        align: "right",
      });
    }

    // ---------------------------------------------------------------- result
    drawResult(game) {
      const result = game.result || {
        code: "hog",
        points: 0,
        label: "NO SCORE",
        distance: 0,
        detail: "",
      };
      if (result.fromDelivery) {
        this.drawDelivery(game);
      } else {
        this.drawSweepScene(game, { frozen: true, hud: false });
      }

      const ctx = this.ctx;
      ctx.save();
      ctx.globalAlpha = 0.58;
      ctx.fillStyle = C.paper;
      ctx.fillRect(0, HEADER, W, H - HEADER);
      ctx.restore();

      const x = 56;
      const y = 142;
      const w = 720;
      const h = 590;
      this.rect(x, y, w, h, C.ink, null);
      this.rect(x, y, 9, h, C.black, null);
      this.rect(x + 9, y, w - 9, 8, C.black, null);

      this.spaced("SHOT RESULT / 本球结果", x + 46, y + 48, 1.6, {
        size: 9,
        weight: 800,
        color: "rgba(5,5,5,0.5)",
      });
      this.text(`STONE ${game.shotIndex + 1} OF 3`, x + 46, y + 86, {
        size: 24,
        weight: 900,
        font: F.display,
        color: C.black,
      });

      // shot points badge, top right
      this.text("SHOT POINTS", x + w - 52, y + 78, {
        size: 8,
        weight: 800,
        color: "rgba(5,5,5,0.42)",
        align: "right",
      });
      this.text("+" + String(result.points || 0).padStart(2, "0"), x + w - 52, y + 128, {
        size: 56,
        weight: 900,
        font: F.display,
        color: C.black,
        align: "right",
      });

      const label = String(result.label || "NO SCORE");
      this.fitText(label, x + 44, y + 182, w - 88, {
        size: 76,
        min: 28,
        weight: 900,
        font: F.display,
        color: C.black,
      });

      this.line(x + 46, y + 222, x + w - 46, y + 222, "rgba(5,5,5,0.2)", 1.2);

      const dist =
        result.code === "score" || result.distance
          ? P.formatDistance(result.distance || 0)
          : "—";
      this.text("DISTANCE TO BROOM", x + 46, y + 260, {
        size: 8,
        weight: 800,
        color: "rgba(5,5,5,0.45)",
      });
      this.text(dist, x + 46, y + 292, {
        size: 24,
        weight: 800,
        font: F.mono,
        color: C.black,
      });
      this.text("RUNNING TOTAL", x + w - 46, y + 260, {
        size: 8,
        weight: 800,
        color: "rgba(5,5,5,0.45)",
        align: "right",
      });
      this.text(
        `${String(game.totalScore).padStart(2, "0")} / 15`,
        x + w - 46,
        y + 292,
        {
          size: 24,
          weight: 800,
          font: F.mono,
          color: C.black,
          align: "right",
        }
      );
      if (result.detail) {
        this.text(result.detail, x + 46, y + 330, {
          size: 11,
          weight: 500,
          color: "rgba(5,5,5,0.56)",
        });
      }

      // target strip
      this.rect(x + 46, y + 360, w - 92, 88, "rgba(5,5,5,0.06)", null);
      this.text("SKIP'S TARGET", x + 64, y + 384, {
        size: 8,
        weight: 800,
        color: "rgba(5,5,5,0.45)",
      });
      this.text(
        `${game.target.x >= 0 ? "+" : ""}${game.target.x.toFixed(2)} m  /  ${game.target.y.toFixed(2)} m`,
        x + 64,
        y + 414,
        { size: 18, weight: 800, font: F.mono, color: C.black }
      );
      this.text(
        game.spinSign > 0 ? "CURL ←" : "CURL →",
        x + w - 64,
        y + 409,
        {
          size: 12,
          weight: 800,
          color: "rgba(5,5,5,0.6)",
          align: "right",
        }
      );

      const last = game.shotIndex >= 2;
      const pulse = 0.55 + Math.sin(game.time * 3.6) * 0.45;
      this.text(
        last ? "SPACE / FINAL SCORES" : "SPACE / NEXT STONE",
        x + 46,
        y + h - 42,
        { size: 17, weight: 900, font: F.display, color: C.black }
      );
      this.text(
        last ? "看看三个人到底刷出了什么。" : "下一位，还是这三个人。",
        x + 46,
        y + h - 22,
        { size: 9, weight: 500, color: "rgba(5,5,5,0.48)" }
      );
      this.circle(x + w - 54, y + h - 48, 5, `rgba(5,5,5,${pulse})`, null);

      this.text("HURRY HARD", x + w - 46, y + h - 22, {
        size: 8,
        weight: 700,
        color: "rgba(5,5,5,0.3)",
        align: "right",
      });
    }

    // ---------------------------------------------------------------- final
    drawFinal(game) {
      const ctx = this.ctx;
      this.rect(0, 0, W, H, C.ink, null);

      // black geometry
      ctx.save();
      ctx.fillStyle = C.black;
      ctx.beginPath();
      ctx.moveTo(W, 0);
      ctx.lineTo(W, 420);
      ctx.lineTo(940, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // ghost house
      ctx.save();
      ctx.globalAlpha = 0.07;
      for (let i = 0; i < 3; i++) {
        this.circle(1220, 680, 250 * [1, 0.667, 0.333][i], "transparent", C.black, 2);
      }
      ctx.restore();

      this.spaced("END 01 / FINAL", 64, 78, 2, {
        size: 10,
        weight: 900,
        color: "rgba(5,5,5,0.55)",
      });
      this.line(64, 96, 1300, 96, "rgba(5,5,5,0.2)", 1);

      this.text("FINAL", 52, 240, {
        size: 152,
        weight: 900,
        font: F.display,
        color: C.black,
      });
      this.text("SCORES", 58, 306, {
        size: 48,
        weight: 900,
        font: F.display,
        color: "rgba(5,5,5,0.35)",
      });
      this.text("三个人，一把键盘，三颗石头。", 66, 354, {
        size: 15,
        weight: 500,
        color: "rgba(5,5,5,0.55)",
      });

      const total = String(game.totalScore).padStart(2, "0");
      this.text(total, 64, 590, {
        size: 292,
        weight: 900,
        font: F.display,
        color: C.black,
      });
      this.text("/ 15", 70, 638, {
        size: 22,
        weight: 900,
        font: F.mono,
        color: "rgba(5,5,5,0.35)",
      });

      const grade = game.grade || {
        title: "BROOM CLOSET",
        cn: "拖把间",
        note: "至少你们把石头扔出去了。",
      };
      this.rect(660, 420, 650, 250, C.black, null);
      this.text(grade.title, 700, 488, {
        size: 44,
        weight: 900,
        font: F.display,
        color: C.ink,
      });
      this.text(grade.cn, 702, 518, {
        size: 14,
        weight: 600,
        color: "rgba(243,240,231,0.62)",
      });
      this.line(702, 540, 1268, 540, C.line, 1);
      this.text(grade.note, 702, 574, {
        size: 12,
        weight: 400,
        font: F.serif,
        color: C.ink,
      });
      this.text("BEST", 702, 622, {
        size: 8,
        weight: 800,
        color: "rgba(243,240,231,0.45)",
      });
      this.text(`${game.bestScore || total} / 15`, 1268, 622, {
        size: 13,
        weight: 800,
        font: F.mono,
        color: C.ink,
        align: "right",
      });

      // shot table
      const rows = game.shots || [];
      for (let i = 0; i < 3; i++) {
        const y = 686 + i * 58;
        const shot = rows[i];
        this.line(660, y - 18, 1310, y - 18, "rgba(5,5,5,0.16)", 1);
        this.text(`0${i + 1}`, 662, y + 10, {
          size: 14,
          weight: 900,
          font: F.mono,
          color: "rgba(5,5,5,0.42)",
        });
        if (!shot) {
          this.text("NOT THROWN", 710, y + 9, {
            size: 10,
            weight: 600,
            color: "rgba(5,5,5,0.32)",
          });
          continue;
        }
        this.text(shot.label || "NO SCORE", 710, y + 9, {
          size: 16,
          weight: 900,
          font: F.display,
          color: C.black,
        });
        this.text(shot.code === "score" ? P.formatDistance(shot.distance) : "—", 1040, y + 9, {
          size: 10,
          weight: 500,
          font: F.mono,
          color: "rgba(5,5,5,0.5)",
        });
        this.text(`+${String(shot.points || 0).padStart(2, "0")}`, 1308, y + 10, {
          size: 16,
          weight: 900,
          font: F.mono,
          color: C.black,
          align: "right",
        });
      }

      const pulse = 0.5 + Math.sin(game.time * 3.4) * 0.5;
      this.rect(64, 760, 410, 64, C.black, null);
      this.text("SPACE / PLAY AGAIN", 84, 790, {
        size: 20,
        weight: 900,
        font: F.display,
        color: C.ink,
      });
      this.text("按空格再来一局", 86, 809, {
        size: 9,
        weight: 500,
        color: "rgba(243,240,231,0.55)",
      });
      this.circle(444, 792, 5, `rgba(5,5,5,${pulse})`, C.black, 1);

      this.text("HURRY HARD / 冰壶乱斗", 64, 862, {
        size: 8,
        weight: 700,
        color: "rgba(5,5,5,0.36)",
      });
      this.text("ICE / FCV1 · DIGITAL CURLING", 1310, 862, {
        size: 8,
        weight: 600,
        color: "rgba(5,5,5,0.36)",
        align: "right",
      });
    }

  }

  root.Renderer = Renderer;
})(typeof globalThis !== "undefined" ? globalThis : this);
