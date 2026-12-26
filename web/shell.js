// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) Viacheslav Shynkarenko

// The page around the game. It loads the bundle the Miri compiler built, puts
// it on the canvas, and turns what the game reports on its `board` into words
// and sound. Nothing that decides what happens in the game belongs here: see
// AGENTS.md.

import { mount } from "./miri-gpu.js";
import * as sound from "./sound.js";

const WAITING = 0;
const FLYING = 1;
const FINALE = 2;
const OVER = 3;
const CHOOSING = 4;
const WAVES = 5;
const WAVE_SECONDS = 60;
const MOST_SEEDS = 1000000;
const BEST = "afkade.best";
const SHIP = "afkade.ship";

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
  ["Undertow", "A discharge pulls the crowd in before it fires."],
  ["Ram", "Fast flight builds a ram. It breaks drones before your armour does."],
  ["Plating", "One more armour plate."],
  ["Tracer", "A discharge shoots ahead of you and lights what it hits."],
  ["Mine", "A discharge leaves a charge behind. The next one sets it off."],
];
const TRACER = 6;
const MINE = 7;
const TRIPWIRE = "Tripwire: a line of fire between you and your mine.";
const LEVEL_BASE = 4;

// What is new in each wave, shown while the wave starts.
const NEWS = [
  "Let them gather. Stay close to charge, then press.",
  "Darters cross where the pink streak is. Amber Cells burst and carry a chain over gaps.",
  "A Grounder. No chain passes its ring until your gun breaks it. White Insulators stop chains too.",
  "Freight trains. Leave the track when it lights up. Red Brutes must be lit twice.",
  "The flood, around a giant Grounder. This is the last wave.",
];
const NEWS_SECONDS = 5;

const element = (id) => document.getElementById(id);
const number = (value) => Math.round(value).toLocaleString("en");
const level = (levels, upgrade) => Math.floor(levels / LEVEL_BASE ** upgrade) % LEVEL_BASE;
const tier = (drones) => (drones < 100 ? 1 : drones < 1000 ? 2 : drones < 10000 ? 3 : 4);

function explain(message) {
  element("cabinet").hidden = true;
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

function paragraphs(...texts) {
  return texts.filter(Boolean).map((text) => {
    const line = document.createElement("p");
    line.textContent = text;
    return line;
  });
}

function build(levels) {
  const owned = UPGRADES.map(([name], upgrade) => [name, level(levels, upgrade)]).filter(([, count]) => count > 0);
  return owned.map(([name, count]) => (count > 1 ? `${name} ${count}` : name)).join(", ");
}

// A card says what the upgrade does, and what it does together with one the
// player already has.
function describe(card, upgrade, levels) {
  const [name, effect] = UPGRADES[upgrade];
  const owned = level(levels, upgrade);
  const partner = { [TRACER]: MINE, [MINE]: TRACER }[upgrade];
  const pair = partner !== undefined && owned === 0 && level(levels, partner) > 0;
  const title = document.createElement("h2");
  title.textContent = name;
  card.replaceChildren(title, ...paragraphs(effect, owned > 0 && `Level ${owned + 1}`, pair && TRIPWIRE));
}

function showChoice(board) {
  const { finaleLit, picks, offers, levels } = board;
  const cards = [...document.querySelectorAll(".card")];
  cards.forEach((card, i) => describe(card, offers[i], levels));
  element("won").textContent = `${number(finaleLit)} drones lit. Pick ${picks > 1 ? `${picks} upgrades` : "an upgrade"}.`;
}

function showEnd({ score, longest, plates, wave, levels, biggest }) {
  const before = recall(BEST);
  if (score > before) remember(BEST, score);
  element("message").replaceChildren(...paragraphs(
    plates > 0 ? "You lit up all five waves." : `The swarm got you in wave ${wave} of ${WAVES}.`,
    `Score ${number(score)}. Longest chain ${number(longest)}. Biggest finale ${number(biggest)}.`,
    levels > 0 && `You flew with ${build(levels)}.`,
    score > before ? "Your best so far." : `Your best ${number(before)}.`,
    "Press to fly again",
  ));
}

let before = { phase: WAITING, chain: 0, plates: 0, picks: 0, levels: 0, ended: false, finaleLit: 0, ship: -1 };

function show(values) {
  const [phase, seconds, score, chain, longest, plates, , , wave, picks, left, middle, right, , levels, biggest, ship] = values;
  const playing = phase === FLYING || phase === FINALE;
  // The chain goes back to 0 when it is counted, so its last value is kept.
  const finaleLit = phase === FINALE ? Math.max(chain, before.finaleLit) : phase === CHOOSING ? before.finaleLit : 0;
  // The last chain of a lost run may still be burning, so the result waits.
  const ended = phase === OVER && chain === 0;
  const board = { phase, score, chain, longest, plates, wave, picks, levels, biggest, finaleLit, ended, ship, offers: [left, middle, right] };

  element("score").hidden = phase === WAITING;
  element("clock").hidden = phase !== FLYING;
  element("chain").hidden = chain === 0;
  element("news").hidden = phase !== FLYING || seconds > NEWS_SECONDS || chain > 0;
  element("news").textContent = NEWS[wave - 1] ?? "";
  element("choice").hidden = phase !== CHOOSING;
  element("title").hidden = phase !== WAITING;
  element("ships").hidden = phase !== WAITING && !ended;
  element("message").hidden = phase !== WAITING && !ended;
  element("score").textContent = number(score);
  element("clock").textContent = `Wave ${wave}   ${Math.ceil(WAVE_SECONDS - seconds)}`;
  element("chain").textContent = number(chain);
  element("chain").dataset.tier = tier(chain);

  if (phase === CHOOSING && (before.phase !== CHOOSING || picks !== before.picks)) showChoice(board);
  if (ended && !before.ended) showEnd(board);
  if (ship !== before.ship) showShip(ship);
  if (phase === FLYING && before.phase !== FLYING) remember(SHIP, ship);

  if (tier(chain) > tier(before.chain)) sound.boom(tier(chain));
  else if (chain > before.chain) sound.climb(chain);
  if (levels !== before.levels && levels > 0) sound.pick();
  if (phase === OVER && before.phase === FLYING) sound.lost();
  else if (playing && before.phase === FLYING && Math.ceil(plates) < Math.ceil(before.plates)) sound.hit();
  before = board;
}

function showShip(chosen) {
  element("ships").replaceChildren(...SHIPS.map((texts) => {
    const label = document.createElement("div");
    label.replaceChildren(...paragraphs(...texts));
    return label;
  }));
  element("ships").children[chosen].className = "chosen";
}

function showMute() {
  element("mute").textContent = sound.isMuted() ? "Sound off" : "Sound on";
}

element("mute").addEventListener("click", () => {
  sound.mute(!sound.isMuted());
  showMute();
});
document.addEventListener("pointerdown", sound.wake);
showMute();

/** The pixels of a picture, one number for each: red in the lowest byte, alpha in the highest. */
async function texels(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  const picture = await createImageBitmap(await response.blob(), { colorSpaceConversion: "none" });
  const context = new OffscreenCanvas(picture.width, picture.height).getContext("2d");
  context.drawImage(picture, 0, 0);
  return new Uint32Array(context.getImageData(0, 0, picture.width, picture.height).data.buffer);
}

async function start() {
  if (!navigator.gpu) {
    explain("Afkade runs on your GPU through WebGPU, which this browser does not offer. A current Chrome, Edge or Safari does.");
    return;
  }
  const response = await fetch("afkade.json");
  if (!response.ok) throw new Error(`afkade.json: HTTP ${response.status}`);
  const manifest = await response.json();
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  // The game reads these numbers once, before its first frame.
  const settings = manifest.buffers.find(({ name }) => name === "settings");
  settings.initialData = [Math.floor(Math.random() * MOST_SEEDS), calm ? 1 : 0, Math.min(recall(SHIP), SHIPS.length - 1)];
  manifest.buffers.find(({ name }) => name === "art").initialData = await texels("art.webp");
  await mount(element("screen"), manifest, { statsBuffer: "board", statsHz: 20, onStats: show });
}

start().catch((error) => {
  console.error(error);
  explain("Afkade could not start on this device. The browser console has the reason.");
});
