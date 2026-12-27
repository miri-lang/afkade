// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) Viacheslav Shynkarenko

// The one pointer the game knows. A mouse moves it by itself. Keys and fingers move it
// from here.

// How far from the ship the pointer is held for full speed, as a part of the screen's height.
const REACH = 0.4;

const screen = document.getElementById("screen");
let at = null;

// The driver wants no more than a place. A made-up pointer could not be captured.
const send = (type) => screen.dispatchEvent(new MouseEvent(type, { clientX: at.x, clientY: at.y, bubbles: true }));

export const middle = (box) => [box.left + box.width / 2, box.top + box.height / 2];

export const isOver = (box) => at !== null && at.x >= box.left && at.x < box.right && at.y >= box.top && at.y < box.bottom;

export function pointAt(x, y) {
  at = { x, y };
  send("pointermove");
}

/** Points away from the ship, which is always in the middle: 1 is full speed right or down. */
export function steer(right, down) {
  const box = screen.getBoundingClientRect();
  const [x, y] = middle(box);
  pointAt(x + right * box.height * REACH, y + down * box.height * REACH);
}

export const press = () => send("pointerdown");

export function release() {
  send("pointerup");
  // A press that begins and ends between two frames reaches the game only as a click.
  send("click");
}
