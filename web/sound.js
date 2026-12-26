// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) Viacheslav Shynkarenko

// The sounds of the game, made on the spot from plain waves. A browser stays
// silent until the player has pressed something, so `wake` comes first.

const MUTED = "afkade.muted";
const LOWEST_NOTE = 110;
// The steps of a pentatonic scale, in semitones: any two of them sound well.
const SCALE = [0, 3, 5, 7, 10];

let context = null;
let output = null;
let muted = false;
try {
  muted = localStorage.getItem(MUTED) === "yes";
} catch {}

export function wake() {
  if (context === null) {
    context = new AudioContext();
    output = context.createGain();
    output.gain.value = muted ? 0 : 0.25;
    output.connect(context.destination);
  }
  context.resume();
}

/** Where other sound goes so that it can be switched off with this one, or `null` before `wake`. */
export const channel = () => output;

// A game that nobody sees stands still, and so does its sound.
document.addEventListener("visibilitychange", () => {
  if (context === null) return;
  if (document.hidden) context.suspend();
  else context.resume();
});

export const isMuted = () => muted;

export function mute(wanted) {
  muted = wanted;
  if (output) output.gain.value = muted ? 0 : 0.25;
  try {
    localStorage.setItem(MUTED, muted ? "yes" : "no");
  } catch {}
}

function tone(from, to, seconds, volume, type = "triangle", delay = 0) {
  if (context === null || muted) return;
  const start = context.currentTime + delay;
  const wave = context.createOscillator();
  const level = context.createGain();
  wave.type = type;
  wave.frequency.setValueAtTime(from, start);
  wave.frequency.exponentialRampToValueAtTime(to, start + seconds);
  level.gain.setValueAtTime(volume, start);
  level.gain.exponentialRampToValueAtTime(0.001, start + seconds);
  wave.connect(level).connect(output);
  wave.start(start);
  wave.stop(start + seconds);
}

const note = (step) => LOWEST_NOTE * 2 ** (Math.floor(step / SCALE.length) + SCALE[step % SCALE.length] / 12);

/** A growing chain of `drones`: each half more drones is one note higher. */
export function climb(drones) {
  const step = Math.floor(Math.log(Math.max(drones, 1)) / Math.log(1.5));
  tone(note(step), note(step), 0.18, 0.5);
}

/** A chain that has just reached tier 2, 3 or 4. */
export function boom(tier) {
  tone(180, 30, 0.5 + tier * 0.15, 1, "sine");
  for (let i = 0; i < tier; i++) tone(note(8 + i * 2), note(8 + i * 2), 0.5, 0.3, "triangle", i * 0.05);
}

/** A coin: it rings, falls through, and the machine wakes up. */
export function coin() {
  tone(2100, 2080, 0.5, 0.5, "sine");
  tone(3150, 3120, 0.35, 0.25, "sine", 0.02);
  tone(160, 60, 0.12, 0.8, "square", 0.22);
  for (let i = 0; i < 6; i++) tone(note(6 + i), note(6 + i), 0.3, 0.35, "triangle", 0.4 + i * 0.09);
}

export const hit = () => tone(140, 40, 0.3, 0.9, "sawtooth");
export const pick = () => [0, 2, 4].forEach((step, i) => tone(note(10 + step), note(10 + step), 0.25, 0.4, "triangle", i * 0.07));
export const lost = () => tone(220, 40, 1.2, 0.8, "sawtooth");
