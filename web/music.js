// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) Viacheslav Shynkarenko

// The music of a run: one song after another for as long as it lasts. A song fades out, and
// the next one fades in from its last bar on. They are not in the same tempo, so they overlap
// only while both are quiet.
//
// The songs are not in this repository, because their licence does not allow it. `make build AUDIO=folder` adds a folder that
// has them, with a `songs.json` that says for each one:
//
//   file    its name in the folder
//   enter   the second it starts from when it follows another song
//   leave   the second at which the next song starts
//
// Without them the list is empty and only the sounds are heard.

import { channel } from "./sound.js";

const LEVEL = 1.2;
const HUSHED = 0.3;
const HUSH_SECONDS = 0.4;
const FADE_IN_SECONDS = 5;
const FADE_OUT_SECONDS = 6;

const list = fetch("audio/songs.json").then((answer) => answer.json()).catch(() => []);
let next = 0;
let run = null;

async function load(context, { file }) {
  const answer = await fetch(`audio/${file}`);
  return context.decodeAudioData(await answer.arrayBuffer());
}

// Plays a song and returns the moment it is over.
function play({ context, volume, sources }, song, from, start) {
  const source = context.createBufferSource();
  const fade = context.createGain();
  const end = start + song.duration - from;
  source.buffer = song;
  source.connect(fade).connect(volume);
  if (from > 0) {
    fade.gain.setValueAtTime(0, start);
    fade.gain.linearRampToValueAtTime(1, start + FADE_IN_SECONDS);
  }
  fade.gain.setValueAtTime(1, end - FADE_OUT_SECONDS);
  fade.gain.linearRampToValueAtTime(0, end);
  source.start(start, from);
  sources.add(source);
  return new Promise((over) => {
    source.onended = () => {
      sources.delete(source);
      over();
    };
  });
}

/** Starts the music of a run. Each run begins with the song after the last one heard. */
export async function start() {
  const songs = await list;
  const output = channel();
  if (songs.length === 0 || output === null) return;
  stop(0);
  const { context } = output;
  const volume = context.createGain();
  volume.gain.value = LEVEL;
  volume.connect(output);
  const mine = { context, volume, sources: new Set() };
  run = mine;

  // Two songs at most are held in memory: the one that plays and the one that follows.
  let begins = 0;
  let from = 0;
  let over = Promise.resolve();
  for (let at = next; ; at = next) {
    const song = songs[at];
    const loaded = await load(context, song).catch(() => null);
    if (loaded === null || run !== mine) return;
    begins = Math.max(begins, context.currentTime);
    const before = over;
    over = play(mine, loaded, from, begins);
    await before;
    if (run !== mine) return;
    next = (at + 1) % songs.length;
    begins += song.leave - from;
    from = songs[next].enter;
  }
}

/** Turns the music down while the player reads, and up again. */
export function hush(quiet) {
  if (run === null) return;
  const { context, volume } = run;
  volume.gain.setTargetAtTime(quiet ? LEVEL * HUSHED : LEVEL, context.currentTime, HUSH_SECONDS / 3);
}

/** Ends the music of a run within `seconds`. */
export function stop(seconds) {
  if (run === null) return;
  const { context, volume, sources } = run;
  run = null;
  volume.gain.cancelScheduledValues(context.currentTime);
  volume.gain.setTargetAtTime(0, context.currentTime, seconds / 5);
  for (const source of sources) source.stop(context.currentTime + seconds);
}
