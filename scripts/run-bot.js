#!/usr/bin/env node
"use strict";

const path = require("path");
const { playGame } = require("../lib/headless-game.js");

function parseArgs(argv) {
  const out = { seed: 2026, json: false, quiet: false, bot: null };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--seed") out.seed = Number(argv[++i]);
    else if (a === "--json") out.json = true;
    else if (a === "--quiet") out.quiet = true;
    else if (!a.startsWith("-")) out.bot = a;
  }
  return out;
}

function loadBot(p) {
  const full = path.resolve(process.cwd(), p);
  return require(full);
}

function main() {
  const args = parseArgs(process.argv);
  if (!args.bot) {
    console.error("Usage: node scripts/run-bot.js <bot.js> [--seed 2026] [--json]");
    process.exit(2);
  }
  const botModule = loadBot(args.bot);
  const result = playGame(botModule, { seed: args.seed });

  if (args.json) {
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  if (!args.quiet) {
    console.log("");
    console.log(`HURRY HARD — bot match`);
    console.log(`bot   : ${result.bot}`);
    console.log(`seed  : ${result.seed}`);
    console.log("");
    for (const shot of result.shots) {
      const r = shot.result;
      const dist = r.code === "score" ? `${Math.round(r.distance * 100)} cm` : "—";
      console.log(
        `  stone ${shot.shotIndex + 1}  +${String(r.points).padStart(2, "0")}  ${r.label.padEnd(17)} ${dist}`
      );
    }
    console.log("");
    console.log(`TOTAL : ${result.total} / ${result.max}`);
    console.log(`CLOSENESS : ${result.totalDistance.toFixed(2)} m aggregate`);
    console.log("");
  } else {
    console.log(
      `${result.bot}\t${result.total}/${result.max}\t${result.totalDistance.toFixed(2)}m\tseed=${result.seed}`
    );
  }
}

main();
