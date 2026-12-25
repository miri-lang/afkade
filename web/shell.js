// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) Viacheslav Shynkarenko

// The page around the game. It loads the bundle the Miri compiler built, puts
// it on the canvas, and says so in words when the browser cannot run it.
// Nothing that decides what happens in the game belongs here: see AGENTS.md.

import { mount } from "./miri-gpu.js";

const screen = document.getElementById("screen");
const notice = document.getElementById("notice");

function explain(message) {
  screen.hidden = true;
  notice.textContent = message;
  notice.hidden = false;
}

async function start() {
  if (!navigator.gpu) {
    explain("Afkade runs on your GPU through WebGPU, which this browser does not offer. A current Chrome, Edge or Safari does.");
    return;
  }
  const response = await fetch("afkade.json");
  if (!response.ok) throw new Error(`afkade.json: HTTP ${response.status}`);
  await mount(screen, await response.json());
}

start().catch((error) => {
  console.error(error);
  explain("Afkade could not start on this device. The browser console has the reason.");
});
