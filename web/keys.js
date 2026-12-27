// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) Viacheslav Shynkarenko

// The keyboard. The game knows only a pointer, so the keys move one: in flight it is held
// away from the ship, which is always in the middle, and between choices it steps from one
// to the next.
// TODO: hand the keys themselves to the game when the web driver has them for a frame.

const DIRECTIONS = {
  ArrowLeft: [-1, 0], KeyA: [-1, 0],
  ArrowRight: [1, 0], KeyD: [1, 0],
  ArrowUp: [0, -1], KeyW: [0, -1],
  ArrowDown: [0, 1], KeyS: [0, 1],
};
const FIRES = ["Space", "Enter"];
const PAUSES = ["KeyP", "Escape"];
// How far from the ship the pointer is held, as a part of the screen's height.
const REACH = 0.4;

const screen = document.getElementById("screen");
const held = new Set();
let isUsed = false;
let isPressed = false;
let at = null;
let scene = { flying: false, choices: "", wayOut: "" };

// The driver wants no more than a place. A made-up pointer could not be captured.
const send = (type) => screen.dispatchEvent(new MouseEvent(type, { clientX: at.x, clientY: at.y, bubbles: true }));

function pointAt(x, y) {
  at = { x, y };
  isUsed = true;
  document.body.classList.add("keys");
  send("pointermove");
}

const middle = (box) => [box.left + box.width / 2, box.top + box.height / 2];

function steer() {
  const box = screen.getBoundingClientRect();
  const [x, y] = middle(box);
  const directions = scene.flying ? [...held].map((code) => DIRECTIONS[code]) : [];
  const right = Math.sign(directions.reduce((sum, [dx]) => sum + dx, 0));
  const down = Math.sign(directions.reduce((sum, [, dy]) => sum + dy, 0));
  const reach = box.height * REACH / Math.max(Math.hypot(right, down), 1);
  pointAt(x + right * reach, y + down * reach);
}

function choose(step) {
  const choices = scene.choices ? [...document.querySelectorAll(scene.choices)] : [];
  const boxes = choices.map((choice) => choice.getBoundingClientRect());
  const pointed = boxes.findIndex((box) => at && at.x >= box.left && at.x < box.right && at.y >= box.top && at.y < box.bottom);
  const from = pointed >= 0 ? pointed : choices.findIndex((choice) => choice.classList.contains("chosen"));
  const next = from < 0 ? Math.floor(choices.length / 2) : Math.min(Math.max(from + step, 0), choices.length - 1);
  if (choices.length > 0) pointAt(...middle(boxes[next]));
}

function release() {
  if (!isPressed) return;
  isPressed = false;
  send("pointerup");
  send("click");
}

/**
 * What the keys act on from now: whether a ship is `flying`, and the selectors of the
 * `choices` on the screen and of the `wayOut` that Escape takes.
 */
export function act(next) {
  scene = next;
  if (isUsed) steer();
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
        pointAt(...middle(document.querySelector(scene.wayOut).getBoundingClientRect()));
        send("pointerdown");
        isPressed = true;
        release();
      } else if (code === "Escape") stepBack();
    } else if (code in DIRECTIONS) {
      held.add(code);
      if (scene.flying) steer();
      else choose(DIRECTIONS[code][0]);
    } else if (fires) {
      if (!isUsed) steer();
      isPressed = true;
      send("pointerdown");
    }
  });
  addEventListener("keyup", ({ code }) => {
    if (FIRES.includes(code)) release();
    if (held.delete(code) && scene.flying) steer();
  });
  addEventListener("blur", () => {
    held.clear();
    release();
    if (isUsed) steer();
  });
  // A hand on the mouse takes over.
  addEventListener("pointermove", ({ isTrusted }) => {
    if (!isTrusted || !isUsed) return;
    isUsed = false;
    document.body.classList.remove("keys");
  });
}
