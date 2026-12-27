// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) Viacheslav Shynkarenko

// Fingers. In flight the first one is a joystick that stands wherever it lands, on the
// screen or beside it, so that a hand never has to cover the ship. A second finger
// anywhere fires, and so does a quick tap. Everywhere else a finger points at things, and
// picks one when it lifts.

import { pointAt, press, release, steer } from "./pointer.js";

const STEERS = "steers";
const FIRES = "fires";
const POINTS = "points";
const RESTS = "rests";
// A thumb this far from where it landed flies at full speed, in pixels of the page. The
// joystick follows one that goes further.
const THROW = 60;
const TAP_MILLISECONDS = 220;
const TAP_SLIP = 14;

const thumb = document.getElementById("thumb");
const fingers = new Map();
let isUsed = false;
let scene = { flying: false };

/** Whether this machine is made for fingers first. */
export const isTouchScreen = matchMedia("(pointer: coarse)").matches;

const isMouse = ({ pointerType }) => pointerType !== "touch" && pointerType !== "pen";
// The buttons of the page stay buttons.
const isForGame = ({ target }) => document.body.classList.contains("playing") && target.closest("button") === null;

function showThumb(finger) {
  thumb.hidden = finger === undefined;
  if (finger === undefined) return;
  thumb.style.left = `${finger.fromX}px`;
  thumb.style.top = `${finger.fromY}px`;
  thumb.style.setProperty("--right", `${finger.x - finger.fromX}px`);
  thumb.style.setProperty("--down", `${finger.y - finger.fromY}px`);
}

const holdsStick = () => [...fingers.values()].some(({ does }) => does === STEERS);

function land({ pointerId, clientX: x, clientY: y, timeStamp }, wakesGame) {
  const does = !scene.flying ? POINTS : holdsStick() ? FIRES : STEERS;
  const finger = { does, x, y, fromX: x, fromY: y, landed: timeStamp, slipped: wakesGame };
  fingers.set(pointerId, finger);
  if (does === POINTS) pointAt(x, y);
  if (does === FIRES) press();
  if (does === STEERS) {
    steer(0, 0);
    showThumb(finger);
  }
}

function slide(finger, { clientX: x, clientY: y }) {
  Object.assign(finger, { x, y });
  if (finger.does === POINTS) pointAt(x, y);
  if (finger.does !== STEERS) return;
  const right = x - finger.fromX;
  const down = y - finger.fromY;
  const distance = Math.hypot(right, down);
  if (distance > TAP_SLIP) finger.slipped = true;
  const pull = Math.max(0, 1 - THROW / distance);
  finger.fromX += right * pull;
  finger.fromY += down * pull;
  steer((x - finger.fromX) / THROW, (y - finger.fromY) / THROW);
  showThumb(finger);
}

function lift({ does, landed, slipped }, { type, timeStamp }) {
  const isLost = type === "pointercancel";
  const isTap = !slipped && timeStamp - landed < TAP_MILLISECONDS;
  if (does === FIRES) release();
  if (does === STEERS) {
    showThumb();
    steer(0, 0);
  }
  if (isLost || does !== POINTS && !(does === STEERS && isTap)) return;
  press();
  release();
}

/** What the fingers act on from now: whether a ship is `flying`. */
export function act(next) {
  const takesOff = next.flying && !scene.flying;
  scene = next;
  if (!isUsed) return;
  for (const finger of fingers.values()) {
    if (finger.does === FIRES) release();
    // A finger that already waits on the screen when a flight starts is its joystick.
    const steers = takesOff && !holdsStick();
    Object.assign(finger, { does: steers ? STEERS : RESTS, fromX: finger.x, fromY: finger.y, slipped: true });
  }
  showThumb([...fingers.values()].find(({ does }) => does === STEERS));
  if (scene.flying) steer(0, 0);
}

/**
 * Starts to listen. `resume` is called when a finger lands, and returns whether that let a
 * paused game go on.
 */
export function listen(resume) {
  // The game gets a pointer that is made from the fingers, so nothing else may see theirs.
  const take = (type, handle) => addEventListener(type, (event) => {
    if (isMouse(event)) {
      if (event.isTrusted) isUsed = false;
      return;
    }
    const finger = fingers.get(event.pointerId);
    if (finger === undefined && !isForGame(event)) return;
    event.stopImmediatePropagation();
    isUsed = true;
    handle(event, finger);
  }, { capture: true });
  take("pointerdown", (event) => land(event, resume()));
  take("pointermove", (event, finger) => finger && slide(finger, event));
  for (const type of ["pointerup", "pointercancel"]) {
    take(type, (event, finger) => {
      if (finger === undefined) return;
      fingers.delete(event.pointerId);
      lift(finger, event);
    });
  }
  for (const type of ["pointerenter", "pointerleave"]) take(type, () => {});
  // No click, no zoom and no magnifying glass comes out of a finger that plays.
  addEventListener("touchstart", (event) => {
    if (isForGame(event)) event.preventDefault();
  }, { passive: false });
}
