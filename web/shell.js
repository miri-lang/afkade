// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) Viacheslav Shynkarenko

// The page around the game. It loads the bundle the Miri compiler built, puts
// it on the canvas, and shows in words what the game reports on its `board`.
// Nothing that decides what happens in the game belongs here: see AGENTS.md.

import { mount } from "./miri-gpu.js";

const WAITING = 0;
const FLYING = 1;
const OVER = 3;
const ROUND_SECONDS = 60;
const BEST = "afkade.best";

const element = (id) => document.getElementById(id);
const number = (value) => Math.round(value).toLocaleString("en");

function explain(message) {
  element("cabinet").hidden = true;
  element("notice").textContent = message;
  element("notice").hidden = false;
}

// Storage can be switched off in a browser. The game then forgets the best score.
function best() {
  try {
    return Number(localStorage.getItem(BEST)) || 0;
  } catch {
    return 0;
  }
}

function remember(score) {
  try {
    localStorage.setItem(BEST, String(score));
  } catch {}
}

function lines(...texts) {
  element("message").replaceChildren(...texts.map((text) => {
    const line = document.createElement("p");
    line.textContent = text;
    return line;
  }));
}

let shown = WAITING;

function show([phase, seconds, score, chain, longest, plates]) {
  const playing = phase !== WAITING;
  element("score").hidden = !playing;
  element("clock").hidden = phase !== FLYING;
  element("chain").hidden = chain === 0;
  element("message").hidden = playing && phase !== OVER;
  element("score").textContent = number(score);
  element("clock").textContent = Math.ceil(ROUND_SECONDS - seconds);
  element("chain").textContent = number(chain);

  // The last chain of a lost round may still be burning, so the result waits.
  if (phase === OVER && shown !== OVER && chain === 0) {
    const before = best();
    if (score > before) remember(score);
    lines(
      plates > 0 ? "You reached the finale." : "The swarm got you.",
      `Score ${number(score)}. Longest chain ${number(longest)}.`,
      score > before ? "Your best so far." : `Your best ${number(before)}.`,
      "Press to play again",
    );
    shown = OVER;
  }
  if (phase !== OVER) shown = phase;
}

async function start() {
  if (!navigator.gpu) {
    explain("Afkade runs on your GPU through WebGPU, which this browser does not offer. A current Chrome, Edge or Safari does.");
    return;
  }
  const response = await fetch("afkade.json");
  if (!response.ok) throw new Error(`afkade.json: HTTP ${response.status}`);
  await mount(element("screen"), await response.json(), { statsBuffer: "board", statsHz: 15, onStats: show });
}

start().catch((error) => {
  console.error(error);
  explain("Afkade could not start on this device. The browser console has the reason.");
});
