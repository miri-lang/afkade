// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) Viacheslav Shynkarenko

// Plays the built game on the GPU without a browser: a wave, its finale, an
// upgrade, the wave after it until the swarm wins, another coin for the same wave, and
// the start of a new run.
//
//   deno run --allow-read --unstable-webgpu tools/smoke.mjs build/site [picture.png]
//
// The pilot is blind. It flies in circles and lights the crowd whenever the
// charge is full, which is enough to gather a chain, and then it stands still. A
// kernel that stops on a fault fails the run. With a second argument it saves
// the picture of a chain.

import { writeFileSync } from "node:fs";
import process from "node:process";
import { openStage, PHASE, png } from "./stage.mjs";

const STEP = 1 / 60;
const LONGEST_WAIT = 90 / STEP;

// A spark lights the drones in its reach at once. What a chain gains after that
// went on from drone to drone, and this pilot's chains gain more than this.
const JUMPED = 100;

// How fast the pilot turns, in radians a second: slower turns lead it into the
// stacks around the start. The circle it points along, as a part of the screen's width,
// is round on the floor and flat in the tilted view.
const TURN = 2;
const CIRCLE = 0.35;
const TILT = 0.6;

// The middle of the third ship, as `src/ships.mi` places it, in points: the screen is
// this many of them wide.
const POINTS_ACROSS = 1280;
const THIRD_SHIP = [756, 350];

// The words that end a lost run, as `src/panels.mi` places them.
const QUIT = [640, 640];

// The middle of the first card, as `src/upgrades.mi` places it.
const FIRST_CARD = [340, 367];

function check(holds, problem) {
  if (holds) return;
  console.error(`smoke: ${problem}`);
  process.exit(1);
}

const stage = await openStage(process.argv[2] ?? "build/site");
const { width, height } = stage;
let played = 0;

async function frames(count) {
  for (let i = 0; i < count; i++) stage.frame(STEP);
  await stage.settled();
  played += count;
}

/** Moves the pointer to a place given in points. */
function pointAt([x, y]) {
  stage.point(x * width / POINTS_ACROSS, y * width / POINTS_ACROSS);
}

/** Plays on, calling `steer` every 10 frames, until the game is in `phase`. */
async function until(phase, problem, steer) {
  const end = played + LONGEST_WAIT;
  while (stage.board.phase !== phase) {
    check(played < end, problem);
    steer();
    await frames(10);
  }
}

await frames(3);
check(stage.board.phase === PHASE.waiting, "the game did not wait for a press");
pointAt(THIRD_SHIP);
await frames(3);
check(stage.board.ship === 2, "pointing at a ship did not light it up");
stage.press();
await frames(3);
check(stage.board.phase === PHASE.flying && stage.board.wave === 1, "a press did not start a run");
stage.point(width / 2, height / 2);
await frames(30);
check(stage.board.ship === 2, "a press on a ship did not choose it");
const { levels: given } = stage.board;
check(given > 0, "the ship brought no upgrade");
check(stage.board.alive > 0, "a run started without a swarm");

let jumped = 0;
let chain = 0;
await until(PHASE.finale, "the first wave did not end in a finale", () => {
  check(stage.board.phase === PHASE.flying, "the pilot was lost in the first wave");
  const turn = played * STEP * TURN;
  stage.point(width / 2 + width * CIRCLE * Math.cos(turn), height / 2 + width * CIRCLE * TILT * Math.sin(turn));
  if (chain > 0) jumped += Math.max(0, stage.board.chain - chain);
  chain = stage.board.chain;
  if (stage.board.charge === 1) {
    stage.press();
    chain = 0;
  }
});
await frames(20);
const picture = await stage.pixels();
check(picture.some((value, i) => value !== picture[i % 3]), "the picture is one flat colour");
if (process.argv[3]) writeFileSync(process.argv[3], png(width, height, picture));

await until(PHASE.choosing, "the finale did not lead to a choice", () => {});
const { score, longest, biggest, picks } = stage.board;
check(jumped > JUMPED, `the sparks went on to only ${jumped} drones`);
check(stage.board["broken.mites"] > JUMPED, `only ${stage.board["broken.mites"]} Mites were seen to break`);
check(score >= longest, `a chain of ${longest} scored only ${score}`);
check(biggest > 0 && picks >= 1, `a finale of ${biggest} bought ${picks} upgrades`);

pointAt(FIRST_CARD);
for (let pick = 0; pick < picks; pick++) {
  const { levels } = stage.board;
  await frames(40);
  stage.press();
  await frames(3);
  check(stage.board.levels > levels, "a press on a card did not pick its upgrade");
}
check(stage.board.phase === PHASE.flying && stage.board.wave === 2, "the last pick did not start the second wave");
check(stage.board.score === score, "the score did not last into the second wave");

stage.point(width / 2, height / 2);
await until(PHASE.over, "the swarm did not end the run", () => {});
const lost = stage.board;
await frames(150);
check(stage.board.count > 0, "a lost run did not ask for another coin");
stage.press();
await frames(3);
const tried = stage.board;
check(tried.phase === PHASE.flying && tried.wave === 2 && tried.coins === 2, "another coin did not buy the wave again");
check(tried.levels === lost.levels && tried.score >= lost.score, "another coin did not keep the upgrades and the score");
check(tried.plates >= 3, "another coin did not mend the ship");

await until(PHASE.over, "the swarm did not end the second try", () => {});
await frames(150);
pointAt(QUIT);
await frames(3);
stage.press();
await frames(3);
check(stage.board.phase === PHASE.over && stage.board.count === 0, "the way out did not end the run");
await frames(60);
stage.press();
await frames(3);
const again = stage.board;
check(again.phase === PHASE.flying && again.wave === 1, "a press did not start a new run");
check(again.score === 0 && again.levels === given, "the new run kept something of the old one");

console.log(`smoke: ${Math.round(played * STEP)} s of play at ${width}x${height}, ${jumped} jumps, longest chain ${longest}, finale ${biggest}, ok`);
process.exit(0);
