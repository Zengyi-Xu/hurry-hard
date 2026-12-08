#!/usr/bin/env node
"use strict";

const path = require("path");
const { playGame } = require("../lib/headless-game.js");

function parseArgs(argv) {
  const out = { seed: 2026, bots: [] };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--seed") out.seed = Number(argv[++i]);
    else if (!a.startsWith("-")) out.bots.push(a);
  }
  return out;
}

function loadBot(p) {
  return require(path.resolve(process.cwd(), p));
}

function main() {
  const args = parseArgs(process.argv);
  if (args.bots.length !== 2) {
    console.error("Usage: node scripts/duel.js <bot-a.js> <bot-b.js> [--seed 2026]");
    process.exit(2);
  }
  const [a, b] = args.bots.map(loadBot);
  const ra = playGame(a, { seed: args.seed });
  const rb = playGame(b, { seed: args.seed });

  console.log("");
  console.log(`HURRY HARD — DUEL  (seed ${args.seed})`);
  console.log("");
  console.log(`  ${ra.bot.padEnd(22)} ${String(ra.total).padStart(2)} / 15   tie-break ${ra.totalDistance.toFixed(2)} m`);
  console.log(`  ${rb.bot.padEnd(22)} ${String(rb.total).padStart(2)} / 15   tie-break ${rb.totalDistance.toFixed(2)} m`);
  console.log("");
  for (let i = 0; i < 3; i++) {
    const sa = ra.shots[i].result;
    const sb = rb.shots[i].result;
    console.log(
      `  stone ${i + 1}: ${ra.bot} +${String(sa.points).padStart(2, "0")}  vs  ` +
        `${rb.bot} +${String(sb.points).padStart(2, "0")}`
    );
  }
  console.log("");
  if (ra.total !== rb.total) {
    console.log(`WINNER: ${ra.total > rb.total ? ra.bot : rb.bot}`);
  } else if (ra.totalDistance !== rb.totalDistance) {
    console.log(
      `TIE ON POINTS — closer aggregate wins: ${
        ra.totalDistance < rb.totalDistance ? ra.bot : rb.bot
      }`
    );
  } else {
    console.log("RESULT: DRAW");
  }
  console.log("");
}

main();
