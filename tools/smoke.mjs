// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) Viacheslav Shynkarenko

// Plays the built game on the GPU without a browser, from the first press to
// the start of a second round:
//
//   deno run --allow-read --unstable-webgpu tools/smoke.mjs build/site [picture.png]
//
// The pilot is blind. It flies in wide circles and lights the crowd whenever the
// charge is full, which is enough to gather a chain. A kernel that stops on a
// fault fails the run. With a second argument it saves the picture of a chain.

import { writeFileSync } from "node:fs";
import process from "node:process";
import { openStage, PHASE, png } from "./stage.mjs";

const STEP = 1 / 60;
const LONGEST_ROUND = 90 / STEP;

// The spark of a full charge lights some 200 drones by itself. A longer chain
// shows that it went on from drone to drone.
const JUMPED = 350;

function check(holds, problem) {
  if (holds) return;
  console.error(`smoke: ${problem}`);
  process.exit(1);
}

const stage = await openStage(process.argv[2] ?? "build/site");
const { width, height } = stage;

async function frames(count) {
  for (let i = 0; i < count; i++) stage.frame(STEP);
  await stage.settled();
}

await frames(3);
check(stage.board.phase === PHASE.waiting, "the game did not wait for a press");
stage.press();
await frames(3);
check(stage.board.phase === PHASE.flying, "a press did not start a round");
await frames(30);
check(stage.board.alive > 0, "a round started without a swarm");

let picture = null;
let played = 0;
while (stage.board.phase !== PHASE.over && played < LONGEST_ROUND) {
  const turn = played * STEP * 0.5;
  stage.point(width * (0.5 + 0.25 * Math.cos(turn)), height * (0.5 + 0.45 * Math.sin(turn)));
  if (stage.board.phase === PHASE.flying && stage.board.charge === 1) stage.press();
  await frames(10);
  played += 10;
  if (picture === null && stage.board.chain > 100) picture = await stage.pixels();
}

const { phase, score, longest } = stage.board;
check(phase === PHASE.over, "the round never ended");
check(longest > JUMPED, `the longest chain was ${longest}, not more than ${JUMPED}`);
check(picture !== null, "no picture of a chain was taken");
check(score >= longest, `a chain of ${longest} scored only ${score}`);
check(picture.some((value, i) => value !== picture[i % 3]), "the picture is one flat colour");
if (process.argv[3]) writeFileSync(process.argv[3], png(width, height, picture));

await frames(90);
stage.press();
await frames(3);
check(stage.board.phase === PHASE.flying && stage.board.score === 0, "a press did not start a second round");

console.log(`smoke: a ${Math.round(played * STEP)} s round at ${width}x${height}, longest chain ${longest}, ok`);
process.exit(0);
