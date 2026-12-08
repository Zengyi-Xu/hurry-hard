/*
 * panic-button — a deliberately simple sparring bot.
 * It sets up the slide easily, releases late, then holds F for the whole
 * sweep. It is here as a "hello world" opponent, not a good strategy.
 */
"use strict";

module.exports = {
  name: "panic-button",
  author: "lead",
  createBot() {
    return {
      reset() {
        this.qSent = false;
      },
      act(state) {
        if (state.phase === "delivery") {
          const d = state.delivery;
          if (!d.pushUsed) {
            const out = { o: true };
            if (d.frontSet > 0.7 && !this.qSent) {
              this.qSent = true;
              out.q = true;
            }
            return out;
          }
          const out = { o: true, w: true };
          if (d.x > d.releaseZoneX + 40) out.space = true;
          return out;
        }
        if (state.phase === "sweep") {
          return { f: true };
        }
        return {};
      },
    };
  },
};
