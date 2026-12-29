// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) Viacheslav Shynkarenko

// The page around the game. It loads the bundle the Miri compiler built, puts
// it on the canvas, and turns what the game reports on its `board` into words
// and sound. Nothing that decides what happens in the game belongs here: see
// AGENTS.md.

import { mount } from "./miri-gpu.js";
import * as cabinet from "./cabinet.js";
import * as keys from "./keys.js";
import * as music from "./music.js";
import { middle, pointAt, press, release } from "./pointer.js";
import * as sound from "./sound.js";
import * as touch from "./touch.js";

// The values of `PHASE` in `src/fields.mi`, and some numbers of `src/tuning.mi`.
// TODO: read them from the built game when it names the constants of the program.
const WAITING = 0;
const FLYING = 1;
const FINALE = 2;
const OVER = 3;
const CHOOSING = 4;
const WAVES = 6;
const WAVE_SECONDS = 60;
const SHEETS = ["art.webp", "dunes.webp", "undercity.webp"];
// The danger of each map announces itself with a sound.
const DANGERS = [sound.train, sound.beam, sound.surge];
const CURTAIN_SECONDS = 1.3;
const CONTINUE_SECONDS = 10;
const COINS_PER_RUN = 3;
const LOST_FADE = 1.5;
const MOST_SEEDS = 1000000;
const BEST = "lumbolt.best";
const SHIP = "lumbolt.ship";

// In the order of `src/ships.mi`, where the kernels know where each one stands and what
// it starts with.
const SHIPS = [
  ["Bastion", "+1 Plating"],
  ["Stormray", "+1 Long Arc"],
  ["Hornet", "+1 Ram"],
  ["Regent", "+1 Lure"],
];

// In the order of `src/upgrades.mi`, where the kernels know what each one does.
const UPGRADES = [
  ["Long Arc", "Sparks jump further from drone to drone."],
  ["Leap", "A chain that dies out jumps one wide gap."],
  ["Lure", "Drones notice you from further away."],
  ["Undertow", "A discharge pulls the crowd in first."],
  ["Ram", "Fly fast to break drones before they hurt."],
  ["Plating", "One more armour plate."],
  ["Tracer", "A discharge also shoots far ahead."],
  ["Mine", "A discharge leaves a mine for the next one."],
];
const TRACER = 6;
const MINE = 7;
const TRIPWIRE = "Tripwire: fire between you and your mine.";
const LEVEL_BASE = 4;

// What is new in each wave, shown while the wave starts.
const NEWS = [
  ["Gather them", "Stay close to charge, then press."],
  ["Freight trains", "Leave the track when it lights up. Cells burst and carry a chain."],
  ["Glass Dunes", "A hot beam hunts you. Drag it through the crowd."],
  ["The Grounder", "It stops every chain. Stay close until your gun breaks it."],
  ["The Undercity", "Water carries your spark. Leave a canal that glows."],
  ["The flood", "The last of the six, around a giant Grounder."],
];
const ENDLESS = ["Endless", "Every wave is faster and hits harder. How far do you get?"];
const NEWS_SECONDS = 5;
const LAST_SECONDS = 10;
const DIGITS = 7;

const element = (id) => document.getElementById(id);
const number = (value) => Math.round(value).toLocaleString("en");
const digits = (value) => String(Math.round(value)).padStart(DIGITS, "0");
const level = (levels, upgrade) => Math.floor(levels / LEVEL_BASE ** upgrade) % LEVEL_BASE;
const tier = (drones) => (drones < 100 ? 1 : drones < 1000 ? 2 : drones < 10000 ? 3 : 4);

function explain(message) {
  element("insert").hidden = true;
  element("invite").hidden = true;
  element("notice").textContent = message;
  element("notice").hidden = false;
}

// Storage can be switched off in a browser. The game then forgets the best score and
// the ship.
function recall(name) {
  try {
    return Number(localStorage.getItem(name)) || 0;
  } catch {
    return 0;
  }
}

function remember(name, value) {
  try {
    localStorage.setItem(name, String(value));
  } catch {}
}

function create(tag, text, className = "") {
  const made = document.createElement(tag);
  made.className = className;
  write(made, text);
  return made;
}

// The lines around the letters are drawn from a second copy of the words.
function write(target, text) {
  if (target.textContent !== text) target.textContent = text;
  if (target.classList.contains("ink")) target.dataset.words = text;
}

const find = (selector) => document.querySelector(selector);

function build(levels) {
  const owned = UPGRADES.map(([name], upgrade) => [name, level(levels, upgrade)]).filter(([, count]) => count > 0);
  return owned.map(([name, count]) => (count > 1 ? `${name} ${count}` : name)).join(", ");
}

// A card says what the upgrade does, or what it does together with one the player
// already has. For one they have it names the level it buys. The game draws the levels.
function describe(card, upgrade, levels) {
  const [name, effect] = UPGRADES[upgrade];
  const owned = level(levels, upgrade);
  const partner = { [TRACER]: MINE, [MINE]: TRACER }[upgrade];
  const pair = partner !== undefined && owned === 0 && level(levels, partner) > 0;
  card.replaceChildren(create("h2", name, "ink"), create("p", pair ? TRIPWIRE : owned > 0 ? `Level ${owned + 1}: ${effect}` : effect));
}

function showChoice({ wave, finaleLit, picks, offers, levels }) {
  document.querySelectorAll(".card").forEach((card, i) => {
    describe(card, offers[i], levels);
    const [name, effect] = card.children;
    // On a phone held upright a card is too small to read, so its words stand below as well.
    element("offers").children[i].replaceChildren(create("b", name.textContent), ` ${effect.textContent}`);
  });
  write(find("#choice .headline"), wave === WAVES ? "All clear" : `Wave ${wave} clear`);
  write(find("#choice .under"), `${number(finaleLit)} drones lit. Pick ${picks > 1 ? `${picks} upgrades` : "an upgrade"}.`);
}

// The best score is one that took a single coin, so it is settled at the first loss.
let isRecord = false;

function settle(score) {
  isRecord = score > recall(BEST);
  if (isRecord) remember(BEST, score);
}

function showEnd({ score, longest, wave, levels, biggest, coins }) {
  write(find("#end .headline"), "Game over");
  const results = [["Score", score], [coins > 1 ? "Best on one coin" : "Best", recall(BEST)], ["Longest chain", longest], ["Biggest finale", biggest]];
  find("#end dl").replaceChildren(...results.map(([name, value]) => {
    const result = document.createElement("div");
    result.append(create("dt", name), create("dd", number(value), "ink"));
    return result;
  }));
  write(find("#end .under"), [
    isRecord && "A new best.",
    wave > WAVES ? `You cleared all six and got to wave ${wave}.` : `The swarm got you in wave ${wave} of ${WAVES}.`,
    coins > 1 && `You paid ${coins} of ${COINS_PER_RUN} coins.`,
    levels > 0 && `You flew with ${build(levels)}.`,
  ].filter(Boolean).join(" "));
}

// The coins that are left, and those that were paid as empty places.
function showPurse(coins) {
  element("purse").replaceChildren(...Array.from({ length: COINS_PER_RUN }, (_, i) => create("i", "", i < COINS_PER_RUN - coins ? "" : "paid")));
  element("purse").ariaLabel = `${COINS_PER_RUN - coins} of ${COINS_PER_RUN} coins left`;
}

function showNews(wave) {
  const [name, hint] = NEWS[wave - 1] ?? ENDLESS;
  element("news").replaceChildren(create("p", name, "ink"), create("p", hint));
}

let game = null;
let isPaused = false;

function pause(wanted) {
  if (game === null || wanted === isPaused) return;
  isPaused = wanted;
  if (isPaused) game.pause();
  else game.resume();
  sound.pause(isPaused);
  element("paused").hidden = !isPaused;
  showLeave();
}

// In flight the first press only pauses.
function stepBack() {
  if (before.phase === FLYING && !isPaused) return pause(true);
  const isOver = before.phase === WAITING || before.ended;
  if (!isOver) pause(true);
  cabinet.leave(!isOver);
}

function showLeave() {
  const pauses = before.phase === FLYING && !isPaused;
  write(element("leave"), pauses ? "Pause" : "Step back");
  element("leave").dataset.icon = pauses ? "pause" : "back";
  document.body.classList.toggle("busy", pauses);
}

let before = { phase: -1, awake: 0, card: -1, chain: 0, plates: 0, picks: 0, levels: 0, ended: false, asking: false, coins: 0, count: 0, finaleLit: 0, ship: -1, wave: 0, running: false, danger: 0, fired: 0, broken: [] };

function show(shown) {
  const { phase, seconds, score, chain, longest, plates, wave, picks, levels, biggest, ship, danger, fired, map, coins, count, awake } = shown;
  const card = shown["offer.card"];
  const offers = ["first", "second", "third"].map((place) => shown[`offer.${place}`]);
  const broken = ["mites", "darters", "cells", "insulators", "brutes"].map((kind) => shown[`broken.${kind}`]);
  const playing = phase === FLYING || phase === FINALE;
  const running = playing || phase === CHOOSING;
  // The chain goes back to 0 when it is counted, so its last value is kept.
  const finaleLit = phase === FINALE ? Math.max(chain, before.finaleLit) : phase === CHOOSING ? before.finaleLit : 0;
  // The last chain of a lost run may still be burning, so the result waits.
  const asking = phase === OVER && count > 0 && count < CONTINUE_SECONDS;
  const ended = phase === OVER && chain === 0 && count === 0 && seconds >= CURTAIN_SECONDS;
  const board = { phase, score, chain, longest, plates, wave, picks, levels, biggest, finaleLit, ended, asking, coins, count, awake, card, ship, running, danger, fired, broken, offers };

  const left = WAVE_SECONDS - seconds;
  const waiting = phase === WAITING || ended;

  element("meters").hidden = !playing;
  element("chain").hidden = chain === 0;
  element("clock").hidden = phase !== FLYING;
  element("news").hidden = phase !== FLYING || seconds > NEWS_SECONDS || chain > 0;
  element("choice").hidden = phase !== CHOOSING;
  element("offers").hidden = phase !== CHOOSING;
  element("end").hidden = !ended;
  element("continue").hidden = !asking;
  element("ships").hidden = !waiting;
  element("press").hidden = !waiting;
  element("hands").hidden = phase !== WAITING;
  element("best").hidden = phase !== WAITING || recall(BEST) === 0;
  if (phase !== before.phase) write(element("best"), `Best ${digits(recall(BEST))}`);
  write(find("#score .number"), digits(score));
  write(element("wave"), phase === FINALE ? "Finale" : `Wave ${wave}`);
  write(element("clock"), String(Math.ceil(left)));
  // Each second begins bright, so the blinking keeps time with the number.
  element("clock").classList.toggle("dim", left < LAST_SECONDS && left % 1 < 0.5);
  write(element("count"), String(Math.floor(count)));
  write(find("#chain .number"), `x${number(chain)}`);
  element("chain").dataset.tier = tier(chain);
  element("chain").classList.toggle("finale", phase !== FLYING);

  if (wave !== before.wave) showNews(wave);
  if (phase === CHOOSING && (before.phase !== CHOOSING || picks !== before.picks)) showChoice(board);
  if (coins === 1 && (asking || ended) && !before.asking && !before.ended) settle(score);
  if (coins !== before.coins) showPurse(coins);
  if (ended && !before.ended) showEnd(board);
  if (ship !== before.ship) showShip(ship);
  if (phase === FLYING && before.phase !== FLYING) remember(SHIP, ship);

  if (tier(chain) > tier(before.chain)) {
    sound.boom(tier(chain));
    cabinet.surge(tier(chain));
  }
  else if (chain > before.chain) sound.climb(chain);
  if (levels !== before.levels && levels > 0) sound.pick();
  if (ended && !before.ended) sound.over();
  if (awake && (waiting && ship !== before.ship || phase === CHOOSING && card >= 0 && card !== before.card)) sound.step();
  if (asking && Math.floor(count) !== Math.floor(before.count)) sound.count(Math.floor(count));
  if (coins > before.coins && before.coins > 0) sound.coin();
  if (playing && fired < before.fired) sound.discharge();
  if (danger > before.danger) DANGERS[map]();
  broken.forEach((count, kind) => {
    if (playing && count > before.broken[kind]) sound.broke(kind, count - before.broken[kind]);
  });
  if (before.phase === FINALE && phase !== FINALE) sound.won();
  if (phase === OVER && before.phase === FLYING) sound.lost();
  else if (playing && before.phase === FLYING && Math.ceil(plates) < Math.ceil(before.plates)) sound.hit(Math.ceil(plates));
  if (running && !before.running) music.start();
  if (!running && before.running) music.stop(LOST_FADE);
  if ((phase === CHOOSING) !== (before.phase === CHOOSING)) music.hush(phase === CHOOSING);
  if (phase !== before.phase || asking !== before.asking || ended !== before.ended) {
    const choices = phase === CHOOSING ? ".card" : waiting ? "#ships > div" : "";
    touch.act({ flying: phase === FLYING });
    keys.act({ flying: phase === FLYING, choices, wayOut: asking ? "#quit" : "" });
  }
  if (!awake && before.awake) cabinet.leave();
  before = board;
  showLeave();
}

function showShip(chosen) {
  element("ships").replaceChildren(...SHIPS.map(([name, upgrade], ship) => {
    const label = document.createElement("div");
    if (ship === chosen) label.className = "chosen";
    label.append(create("p", name, "ink"), create("p", upgrade));
    return label;
  }));
}

function showMute() {
  write(element("mute"), sound.isMuted() ? "Sound off" : "Sound on");
  element("mute").dataset.icon = sound.isMuted() ? "silent" : "sound";
}

element("mute").addEventListener("click", () => {
  sound.mute(!sound.isMuted());
  showMute();
});
element("leave").addEventListener("click", stepBack);
// The words of an offer pick its card.
[...element("offers").children].forEach((offer, i) => offer.addEventListener("click", () => {
  pointAt(...middle(document.querySelectorAll(".card")[i].getBoundingClientRect()));
  press();
  release();
}));
// A button that keeps the focus after a click would take the next press of a key.
element("switches").addEventListener("pointerup", ({ target }) => setTimeout(() => target.blur()));
document.addEventListener("pointerdown", ({ target }) => {
  sound.wake();
  if (target === element("screen")) pause(false);
});
// A touch may start sound only when it ends.
document.addEventListener("touchend", sound.wake);
document.addEventListener("visibilitychange", () => {
  if (document.hidden && before.phase === FLYING && before.awake) pause(true);
});
keys.listen(() => pause(!isPaused), stepBack);
touch.listen(() => {
  const wasPaused = isPaused;
  pause(false);
  return wasPaused;
});
if (touch.isTouchScreen) {
  // Out of the corner of the screen, where a thumb steers, into the corner of the window.
  document.querySelector("main").append(element("switches"));
  document.body.classList.add("fingers");
  write(element("hands"), "One thumb steers. Tap with the other to fire.");
}
showMute();
for (const words of document.querySelectorAll(".ink")) write(words, words.textContent);

async function download(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return response;
}

/** The pixels of a picture, one number for each: red in the lowest byte, alpha in the highest. */
async function texels(response) {
  const picture = await createImageBitmap(await response.blob(), { colorSpaceConversion: "none" });
  const { width, height } = picture;
  const context = new OffscreenCanvas(width, height).getContext("2d");
  context.drawImage(picture, 0, 0);
  picture.close();
  return new Uint32Array(context.getImageData(0, 0, width, height).data.buffer);
}

/** The pixels of all the sheets, one below the other, in the order of `src/art.mi`. */
async function sheets(responses, length) {
  const all = new Uint32Array(length);
  let at = 0;
  // One after the other: all of them open at once are more than a tablet likes to give.
  for (const response of responses) {
    const part = await texels(response);
    all.set(part, at);
    at += part.length;
  }
  return all;
}

// The driver writes what goes wrong on the console, which a tablet does not have.
function watch(device) {
  device.addEventListener("uncapturederror", ({ error }) => explain(`Lumbolt cannot run on this GPU. ${error.message}`), { once: true });
}

/** Says why the game stopped on its own. */
function end({ reason, message }) {
  if (reason === "device-lost") explain("The browser has taken the GPU away from the game. Load the page again to play.");
  else explain(`The game has stopped on an error of its own. Load the page again to play. ${message}`);
}

async function start() {
  if (!navigator.gpu) {
    explain("Lumbolt runs on your GPU through WebGPU, which this browser does not offer. An iPad or iPhone needs iPadOS or iOS 26, whichever browser it uses. On Android, use a current Chrome on Android 12 or later. On a computer, use a current Chrome or Edge, or Safari on macOS 26.");
    return;
  }
  const [program, ...pictures] = await Promise.all(["lumbolt.json", ...SHEETS].map(download));
  const manifest = await program.json();
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  // The game reads these numbers once, before its first frame.
  const settings = manifest.buffers.find(({ name }) => name === "settings");
  settings.initialData = [Math.floor(Math.random() * MOST_SEEDS), calm ? 1 : 0, Math.min(recall(SHIP), SHIPS.length - 1), touch.isTouchScreen ? 1 : 0];
  const art = manifest.buffers.find(({ name }) => name === "art");
  art.initialData = await sheets(pictures, art.length);
  const board = manifest.buffers.find(({ name }) => name === "board");
  game = await mount(element("screen"), manifest, {
    statsBuffer: "board",
    statsHz: 20,
    onStats: (values) => show(Object.fromEntries(board.lanes.map(({ name }, i) => [name, values[i]]))),
    onEnd: end,
  });
  art.initialData = null;
  const { device } = element("screen").getContext("webgpu").getConfiguration?.() ?? {};
  if (device) watch(device);
  cabinet.ready(() => pause(false));
}

start().catch((error) => {
  console.error(error);
  explain(`Lumbolt could not start on this device. ${error.message}`);
});
