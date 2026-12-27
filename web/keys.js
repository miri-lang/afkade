// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) Viacheslav Shynkarenko

// The keyboard. The game knows only a pointer, so the keys move one: in flight it is held
// away from the ship, and between choices it steps from one to the next.
// TODO: hand the keys themselves to the game when the web driver has them for a frame.

import { isOver, middle, pointAt, press, release, steer } from "./pointer.js";

const DIRECTIONS = {
  ArrowLeft: [-1, 0], KeyA: [-1, 0],
  ArrowRight: [1, 0], KeyD: [1, 0],
  ArrowUp: [0, -1], KeyW: [0, -1],
  ArrowDown: [0, 1], KeyS: [0, 1],
};
const FIRES = ["Space", "Enter"];
const PAUSES = ["KeyP", "Escape"];

const held = new Set();
let isUsed = false;
let isPressed = false;
let scene = { flying: false, choices: "", wayOut: "" };

function use(isNow) {
  isUsed = isNow;
  document.body.classList.toggle("keys", isNow);
}

function fly() {
  const directions = scene.flying ? [...held].map((code) => DIRECTIONS[code]) : [];
  const right = Math.sign(directions.reduce((sum, [dx]) => sum + dx, 0));
  const down = Math.sign(directions.reduce((sum, [, dy]) => sum + dy, 0));
  const slant = Math.max(Math.hypot(right, down), 1);
  steer(right / slant, down / slant);
}

function choose(step) {
  const choices = scene.choices ? [...document.querySelectorAll(scene.choices)] : [];
  const boxes = choices.map((choice) => choice.getBoundingClientRect());
  const pointed = boxes.findIndex(isOver);
  const from = pointed >= 0 ? pointed : choices.findIndex((choice) => choice.classList.contains("chosen"));
  const next = from < 0 ? Math.floor(choices.length / 2) : Math.min(Math.max(from + step, 0), choices.length - 1);
  if (choices.length > 0) pointAt(...middle(boxes[next]));
}

function letGo() {
  if (isPressed) release();
  isPressed = false;
}

/**
 * What the keys act on from now: whether a ship is `flying`, and the selectors of the
 * `choices` on the screen and of the `wayOut` that Escape takes.
 */
export function act(next) {
  scene = next;
  if (isUsed) fly();
}

/**
 * Starts to listen. `pause` is called when the player wants the game to stop or to go on,
 * and `stepBack` when the player wants to leave the screen.
 */
export function listen(pause, stepBack) {
  addEventListener("keydown", (event) => {
    const { code, repeat, ctrlKey, metaKey, altKey, target } = event;
    if (ctrlKey || metaKey || altKey || !document.body.classList.contains("playing")) return;
    const fires = FIRES.includes(code);
    if (fires && target instanceof HTMLButtonElement) return;
    if (code in DIRECTIONS || fires) event.preventDefault();
    if (repeat) return;
    if (PAUSES.includes(code)) {
      if (scene.flying) pause();
      else if (code === "Escape" && scene.wayOut) {
        use(true);
        pointAt(...middle(document.querySelector(scene.wayOut).getBoundingClientRect()));
        press();
        release();
      } else if (code === "Escape") stepBack();
    } else if (code in DIRECTIONS) {
      use(true);
      held.add(code);
      if (scene.flying) fly();
      else choose(DIRECTIONS[code][0]);
    } else if (fires) {
      if (!isUsed) fly();
      use(true);
      isPressed = true;
      press();
    }
  });
  addEventListener("keyup", ({ code }) => {
    if (FIRES.includes(code)) letGo();
    if (held.delete(code) && scene.flying) fly();
  });
  addEventListener("blur", () => {
    held.clear();
    letGo();
    if (isUsed) fly();
  });
  // A hand on the mouse or on the screen takes over.
  for (const type of ["pointermove", "touchstart"]) {
    addEventListener(type, ({ isTrusted }) => {
      if (isTrusted && isUsed) use(false);
    });
  }
}
