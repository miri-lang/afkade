// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) Viacheslav Shynkarenko

// The sounds of the game. A browser stays silent until the player has pressed
// something, so `wake` comes first.
//
// A build can bring recorded sounds, all in one file, with a `sounds.json` that says
// where in it each one starts and how long it is (see `make build AUDIO=folder`). They
// are not in this repository, because their licence does not allow it. Without them
// the most important ones are made on the spot from plain waves.

const MUTED = "lumbolt.muted";
const LOWEST_NOTE = 110;
// The steps of a pentatonic scale, in semitones: any two of them sound well.
const SCALE = [0, 3, 5, 7, 10];

// The notes of a lost run, in hertz: D, B flat, A, F, D.
const FALLING = [587, 466, 440, 349, 294];

// How loud the recorded sounds are beside the made ones.
const RECORDED = 1.7;
// A crowd breaks in one moment. The same sound starts again only after this many seconds.
const LEAST_GAP = 0.09;
// In the order of `src/kinds.mi`: the sound of a kind that breaks, and its loudness.
// TODO: name each kind here when the built game names the constants of the program.
const BREAKING = [["break-drone", 0.7], ["break-darter", 0.9], ["break-cell", 0.6], ["break-insulator", 0.9], ["break-brute", 1.1]];
// The gun breaks a Mite five times a second. Fewer than this at once make no sound.
const FEW_MITES = 3;
// The last seconds of a countdown sound higher.
const LATE = 3;
// So many drones breaking together are as loud as it gets.
const CROWD = 30;

const list = fetch("audio/sounds.json").then((answer) => answer.json()).catch(() => ({}));
let recording = null;
let parts = {};
const played = {};
let context = null;
let output = null;
let muted = false;
let isPaused = false;
try {
  muted = localStorage.getItem(MUTED) === "yes";
} catch {}

// An iPhone treats the sound of a page like a ringtone, which its silent switch turns off.
// Here the player has a switch in the game, so the sound is played like music. While it is
// off, the music of another app may go on.
function claim() {
  if (navigator.audioSession) navigator.audioSession.type = muted ? "ambient" : "playback";
}

export function wake() {
  if (context === null) {
    claim();
    context = new AudioContext();
    output = context.createGain();
    output.gain.value = muted ? 0 : 0.25;
    // Many sounds at once must not crackle.
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -6;
    limiter.ratio.value = 12;
    output.connect(limiter).connect(context.destination);
    load();
  }
  if (!isPaused) context.resume();
}

async function load() {
  const { file, parts: found } = await list;
  if (file === undefined) return;
  try {
    const answer = await fetch(`audio/${file}`);
    recording = await context.decodeAudioData(await answer.arrayBuffer());
    parts = found;
  } catch {}
}

// Plays a recorded sound, and returns whether there is one. A `rate` of 2 is an octave up.
function play(name, volume = 1, rate = 1) {
  if (parts[name] === undefined) return false;
  const now = context.currentTime;
  if (muted || now - (played[name] ?? -1) < LEAST_GAP) return true;
  played[name] = now;
  const [start, seconds] = parts[name];
  const source = context.createBufferSource();
  const level = context.createGain();
  source.buffer = recording;
  source.playbackRate.value = rate;
  level.gain.value = volume * RECORDED;
  source.connect(level).connect(output);
  source.start(now, start, seconds);
  return true;
}

/** Where other sound goes so that it can be switched off with this one, or `null` before `wake`. */
export const channel = () => output;

// A game that nobody sees stands still, and so does its sound.
document.addEventListener("visibilitychange", () => {
  if (context === null) return;
  if (document.hidden) context.suspend();
  else if (!isPaused) context.resume();
});

/** Stops all sound where it is, or lets it go on. */
export function pause(wanted) {
  isPaused = wanted;
  if (isPaused) context?.suspend();
  else context?.resume();
}

export const isMuted = () => muted;

export function mute(wanted) {
  muted = wanted;
  claim();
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
  // Recorded, a note is higher for every second step, or a long chain would leave hearing.
  if (!play("chain-link", 0.7, note(Math.floor(step / 2)) / LOWEST_NOTE)) tone(note(step), note(step), 0.18, 0.5);
}

/** A chain that has just reached tier 2, 3 or 4. */
export function boom(tier) {
  if (play("discharge-big", 0.7 + tier * 0.1, 1.3 - tier * 0.1)) return;
  tone(180, 30, 0.5 + tier * 0.15, 1, "sine");
  for (let i = 0; i < tier; i++) tone(note(8 + i * 2), note(8 + i * 2), 0.5, 0.3, "triangle", i * 0.05);
}

/** A coin: it rings, falls through, and the machine wakes up. */
export function coin() {
  if (play("coin", 2.2)) return;
  tone(2100, 2080, 0.5, 0.5, "sine");
  tone(3150, 3120, 0.35, 0.25, "sine", 0.02);
  tone(160, 60, 0.12, 0.8, "square", 0.22);
  for (let i = 0; i < 6; i++) tone(note(6 + i), note(6 + i), 0.3, 0.35, "triangle", 0.4 + i * 0.09);
}

/** The countdown to the end of a lost run, with so many seconds `left`. */
export function count(left) {
  const isLate = left <= LATE;
  if (!play("count", 0.4, isLate ? 1.5 : 1)) tone(isLate ? 660 : 440, isLate ? 640 : 420, 0.16, 0.45, "square");
}

/** The pointer has moved on to another ship or card. */
export function step() {
  if (!play("step", 0.6)) tone(1300, 900, 0.03, 0.25, "square");
}

/** So many `drones` of `kind` that have just broken. */
export function broke(kind, drones) {
  if (kind === 0 && drones < FEW_MITES) return;
  const [name, volume] = BREAKING[kind];
  const crowd = Math.min(1, 0.35 + Math.log(drones) / Math.log(CROWD) * 0.65);
  play(name, volume * crowd, 0.9 + Math.random() * 0.2);
}

/** A plate that is gone, with so many `left`. The last one sounds a warning. */
export function hit(left) {
  if (!play(left > 1 ? "plate-lost" : "last-plate")) tone(140, 40, 0.3, 0.9, "sawtooth");
}

export function pick() {
  if (!play("upgrade")) [0, 2, 4].forEach((step, i) => tone(note(10 + step), note(10 + step), 0.25, 0.4, "triangle", i * 0.07));
}

export function lost() {
  if (!play("run-lost")) tone(220, 40, 1.2, 0.8, "sawtooth");
}

/** The end of a lost run, once the result is shown: a line that falls to its lowest note. */
export function over() {
  if (!play("game-over")) FALLING.forEach((hertz, i) => tone(hertz, hertz, i === FALLING.length - 1 ? 1.4 : 0.35, 0.5, "triangle", i * 0.25));
}

export const discharge = () => play("discharge", 1.6);
export const train = () => play("train", 0.8);

/** The hot beam: it charges up, then burns. */
export function beam() {
  if (!play("beam", 0.8)) tone(90, 700, 1.6, 0.35, "sawtooth");
}

/** The surge: a canal hums, then lightning runs through it. */
export function surge() {
  if (play("surge", 0.9)) return;
  tone(60, 130, 1.6, 0.6, "sawtooth");
  tone(1800, 90, 0.6, 0.6, "square", 1.6);
}

export const won = () => play("wave-won");
