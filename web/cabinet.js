// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) Viacheslav Shynkarenko

// The arcade machine around the game. The page opens on the whole machine. A coin
// goes in, and the view moves up to the screen, where the game takes over. When nobody
// plays any more, it moves back.
//
// The machine is one painting with the game in its dark screen. Places are in the
// painting's own pixels: `--u` is the size of one of them when the view is close.

import * as sound from "./sound.js";

const PAINTING = { width: 5440, height: 3060 };
const MACHINE_WIDTH = 2900;
const SCREEN = { x: 2719, y: 1248, width: 1440, height: 810 };
const DOOR = { x: 2720, y: 2400, width: 1000, height: 1100 };
// How much of the window the screen may take: of its width when it is wide, when it is
// tall, and of its height.
const WIDE_SHARE = 0.8;
const TALL_SHARE = 0.96;
const HEIGHT_SHARE = 0.9;
// Of the height that is left, this much lies above the screen. The controls show below.
const ABOVE = 0.22;
// Never so much that the marquee shows: the game has its title on the screen by then.
const MOST_ABOVE = 215;

// The joystick leans all the way when the pointer is this far from the middle of the
// screen, as a part of its height.
const LEVER = 0.35;

const TO_DOOR = 900;
const COIN_FLIES = 1150;
const COIN_SLIPS_IN = 170;
const TO_SCREEN = 1500;
const SMOOTH = "cubic-bezier(0.65, 0, 0.25, 1)";

const machine = document.getElementById("machine");
const coin = document.getElementById("coin");
const insert = document.getElementById("insert");
const stick = document.getElementById("stick");
const invite = document.getElementById("invite");
const screen = document.getElementById("screen");
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

let unit = 1;
let view = far;
let pointer = { clientX: innerWidth / 2, clientY: innerHeight / 2 };
let isReady = false;
let isPaid = false;
let goOn = () => {};

// Each view is a scale, a place in the painting, and how far down the window it stands.
function far() {
  const covering = Math.max(innerWidth / PAINTING.width, innerHeight / PAINTING.height);
  return look(Math.min(covering, innerWidth / MACHINE_WIDTH), PAINTING.width / 2, PAINTING.height / 2);
}

function door() {
  return look(Math.min(innerWidth / DOOR.width, innerHeight / DOOR.height), DOOR.x, DOOR.y);
}

function near() {
  const height = SCREEN.height * unit;
  const above = Math.min((innerHeight - height) * ABOVE, MOST_ABOVE * unit);
  return look(unit, SCREEN.x, SCREEN.y, (above + height / 2) / innerHeight);
}

function look(size, x, y, middle = 0.5) {
  const left = Math.round(innerWidth / 2 - x * size);
  const top = Math.round(innerHeight * middle - y * size);
  return `translate(${left}px, ${top}px) scale(${size / unit})`;
}

// The joystick follows the pointer, wherever the hand that moves it is.
function lean() {
  const box = screen.getBoundingClientRect();
  const lever = (offset) => (isPlaying() ? Math.max(-1, Math.min(1, offset / box.height / LEVER)).toFixed(2) : 0);
  stick.style.setProperty("--right", lever(pointer.clientX - box.left - box.width / 2));
  stick.style.setProperty("--down", lever(pointer.clientY - box.top - box.height / 2));
}

function layOut() {
  const share = innerWidth > innerHeight ? WIDE_SHARE : TALL_SHARE;
  unit = Math.min(innerWidth * share / SCREEN.width, innerHeight * HEIGHT_SHARE / SCREEN.height);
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

addEventListener("resize", layOut);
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
