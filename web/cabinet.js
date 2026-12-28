// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) Viacheslav Shynkarenko

// The arcade machine around the game. The page opens on the whole machine. A coin
// goes in, and the view moves up to the screen, where the game takes over. When nobody
// plays any more, it moves back.
//
// The machine is one painting with the game in its dark screen. Places are in the
// painting's own pixels: `--u` is the size of one of them when the view is close.

import * as sound from "./sound.js";
import { isTouchScreen } from "./touch.js";

const PAINTING = { width: 5440, height: 3060 };
const MACHINE_WIDTH = 2900;
// From above the marquee to below the coin door: what the first view always shows.
const FACE = { top: 210, height: 2390 };
const SCREEN = { x: 2719, y: 1248, width: 1440, height: 810 };
const DOOR = { x: 2720, y: 2400, width: 1000, height: 1100 };
// On a tall window the machine stands higher than the middle, clear of the words below it.
const TALL_MIDDLE = 0.42;
// How much of the window the screen may take: of its width when it is wide, when it is
// tall, and of its height. On a phone it takes nearly all of it.
const WIDE_SHARE = 0.8;
const TALL_SHARE = 0.96;
const HEIGHT_SHARE = 0.9;
const PHONE = 500;
const PHONE_SHARE = 0.97;
// The switches of a touch screen stand in a strip beside the screen, or above it, so wide in
// pixels of the page.
const STRIP = isTouchScreen ? 56 : 0;
// Of the height that is left, this much lies above the screen. The controls show below.
const ABOVE = 0.22;

// The joystick leans all the way when the pointer is this far from the middle of the
// screen, as a part of its height.
const LEVER = 0.35;

const TO_DOOR = 900;
const COIN_FLIES = 1150;
const COIN_SLIPS_IN = 170;
const TO_SCREEN = 1500;
const SMOOTH = "cubic-bezier(0.65, 0, 0.25, 1)";

const main = document.querySelector("main");
const machine = document.getElementById("machine");
const coin = document.getElementById("coin");
const insert = document.getElementById("insert");
const stick = document.getElementById("stick");
const invite = document.getElementById("invite");
const screen = document.getElementById("screen");
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

// The window, and the part of it that no notch, rounded corner or bar of the phone covers.
let room = { width: innerWidth, height: innerHeight };
let safe = { left: 0, top: 0, width: innerWidth, height: innerHeight };
let unit = 1;
let view = far;
let pointer = { clientX: innerWidth / 2, clientY: innerHeight / 2 };
let isReady = false;
let isPaid = false;
let goOn = () => {};

function measure() {
  const { paddingLeft, paddingTop, paddingRight, paddingBottom } = getComputedStyle(main);
  const [left, top, right, bottom] = [paddingLeft, paddingTop, paddingRight, paddingBottom].map(parseFloat);
  room = { width: main.clientWidth, height: main.clientHeight };
  safe = { left, top, width: room.width - left - right, height: room.height - top - bottom };
}

const isWide = () => room.width > room.height;

// Each view is a scale, a place in the painting, and where in the window that place is.
function far() {
  const covering = Math.max(room.width / PAINTING.width, room.height / PAINTING.height);
  const size = Math.min(covering, room.width / MACHINE_WIDTH, room.height / FACE.height);
  const middle = Math.min(PAINTING.height / 2, FACE.top + room.height / size / 2);
  return look(size, PAINTING.width / 2, middle, room.width / 2, room.height * (isWide() ? 0.5 : TALL_MIDDLE));
}

function door() {
  return look(Math.min(room.width / DOOR.width, room.height / DOOR.height), DOOR.x, DOOR.y);
}

function near() {
  const height = SCREEN.height * unit;
  const above = Math.max((safe.height - height) * ABOVE, isWide() ? 0 : STRIP);
  return look(unit, SCREEN.x, SCREEN.y, safe.left + safe.width / 2, safe.top + above + height / 2);
}

function look(size, x, y, across = room.width / 2, down = room.height / 2) {
  return `translate(${Math.round(across - x * size)}px, ${Math.round(down - y * size)}px) scale(${size / unit})`;
}

// The joystick follows the pointer, wherever the hand that moves it is.
function lean() {
  const box = screen.getBoundingClientRect();
  const lever = (offset) => (isPlaying() ? Math.max(-1, Math.min(1, offset / box.height / LEVER)).toFixed(2) : 0);
  stick.style.setProperty("--right", lever(pointer.clientX - box.left - box.width / 2));
  stick.style.setProperty("--down", lever(pointer.clientY - box.top - box.height / 2));
}

function layOut() {
  measure();
  const isPhone = Math.min(room.width, room.height) < PHONE;
  const share = isWide() ? (isPhone ? 1 : WIDE_SHARE) : TALL_SHARE;
  const width = Math.min(room.width * share, safe.width - (isWide() ? 2 * STRIP : 0));
  const height = safe.height * (isPhone ? PHONE_SHARE : HEIGHT_SHARE);
  unit = Math.min(width / SCREEN.width, height / SCREEN.height);
  machine.style.setProperty("--u", `${unit}px`);
  machine.style.transform = view();
}

async function moveTo(next, duration) {
  const from = machine.style.transform;
  view = next;
  machine.style.transform = view();
  await machine.animate([{ transform: from }, { transform: view() }], { duration, easing: SMOOTH }).finished;
}

// The coin comes from the player's hand, spins, turns its edge to the slot, and is
// gone when its last part is in.
async function throwCoin() {
  const at = (x, y, size, turn) => ({ transform: `translate(calc(${x} * var(--u)), calc(${y} * var(--u))) scale(${size}) rotateX(${turn / 9}deg) rotateY(${turn}deg)` });
  coin.hidden = false;
  await coin.animate([
    { ...at(420, 760, 5.5, 0), easing: "cubic-bezier(0.2, 0.7, 0.4, 1)" },
    { ...at(150, -170, 3.2, 540), offset: 0.55, easing: "cubic-bezier(0.5, 0, 0.7, 0.6)" },
    { transform: "translate(0, 0) scale(1.08) rotateX(0deg) rotateY(1170deg)" },
  ], { duration: COIN_FLIES, fill: "forwards" }).finished;
  sound.coin();
  await coin.animate([
    { transform: "scale(1, 1) rotateY(90deg)" },
    { transform: "scale(1, 0) rotateY(90deg)" },
  ], { duration: COIN_SLIPS_IN, easing: "ease-in", fill: "forwards" }).finished;
  coin.hidden = true;
}

/** Lets every light on the machine flare up, more for a longer chain. */
export function surge(tier) {
  if (calm) return;
  for (const light of machine.querySelectorAll(".light")) {
    // It dies down to what the style sheet says.
    light.animate([{ offset: 0, opacity: 1, scale: 1 + tier * 0.25 }], { duration: 250 + tier * 200, easing: "ease-out" });
  }
}

const isPlaying = () => document.body.classList.contains("playing");

// The game shows its title once a pointer says that somebody is there.
const greet = () => screen.dispatchEvent(new MouseEvent("pointermove", pointer));

/**
 * The game runs. It may have taken longer than the coin and the way in. `resume` is called
 * whenever the player is back at the screen.
 */
export function ready(resume) {
  isReady = true;
  goOn = resume;
  if (isPlaying()) greet();
}

/**
 * The view goes back to the whole machine. A run that is `paused` waits there. Otherwise
 * nobody is at the screen any more, and the machine asks for a coin.
 */
export async function leave(paused = false) {
  if (!isPlaying()) return;
  document.body.classList.remove("playing");
  isPaid = paused;
  // The game understands a pointer this far off the screen as a player who has left.
  if (!paused) screen.dispatchEvent(new MouseEvent("pointermove", { clientX: -9 * innerWidth }));
  screen.dispatchEvent(new MouseEvent("pointerleave"));
  lean();
  ask(paused ? "Resume" : "Insert coin", false);
  insert.hidden = false;
  if (calm) {
    view = far;
    machine.style.transform = view();
  } else await moveTo(far, TO_SCREEN);
  insert.disabled = false;
}

function ask(words, isSteady) {
  invite.textContent = invite.dataset.words = words;
  invite.classList.toggle("paid", isSteady);
}

async function play() {
  insert.disabled = true;
  sound.wake();
  if (!calm && !isPaid) {
    await moveTo(door, TO_DOOR);
    await throwCoin();
    ask("Credit 1", true);
    surge(4);
  }
  if (!calm) await moveTo(near, TO_SCREEN);
  view = near;
  machine.style.transform = view();
  document.body.classList.add("playing");
  insert.hidden = true;
  if (isReady) greet();
  goOn();
}

// A phone that is turned tells the window its new size too early, with numbers that are still
// the old ones. The page itself is measured when it has really changed.
new ResizeObserver(layOut).observe(main);
addEventListener("pointermove", ({ clientX, clientY }) => {
  pointer = { clientX, clientY };
  if (isPlaying()) lean();
});
addEventListener("pointerdown", ({ clientX, clientY }) => {
  pointer = { clientX, clientY };
  document.getElementById("buttons").animate([{ opacity: 1 }, { opacity: 0 }], 220);
});
insert.addEventListener("click", play);
// Any of the big keys drops the coin.
addEventListener("keydown", (event) => {
  if (insert.disabled || insert.hidden || event.target instanceof HTMLAnchorElement || !["Space", "Enter"].includes(event.code)) return;
  event.preventDefault();
  if (!event.repeat) play();
});
layOut();
