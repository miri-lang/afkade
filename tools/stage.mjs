// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) Viacheslav Shynkarenko

// A stage for the built game without a browser: a canvas the driver can draw
// on, a pointer to steer with, and a clock that moves only when told to.

import { Buffer } from "node:buffer";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { deflateSync } from "node:zlib";

const BOARD = [
  "phase", "seconds", "score", "chain", "longest", "plates", "charge", "alive",
  "wave", "picks", "left", "middle", "right", "card", "levels", "biggest",
  "ship", "train", "fired", "mites", "darters", "cells", "insulators", "brutes",
  "map", "coins", "count", "awake",
];
export const PHASE = { waiting: 0, flying: 1, finale: 2, over: 3, choosing: 4 };

/**
 * Mounts the game in `site` and returns the controls to play it with.
 * `settings` is what the page would tell it: a seed, 1 for less motion, a ship, and 1 for a
 * touch screen.
 * `art` is the sheets as the page would hand them over. Without it the maps are black.
 */
export async function openStage(site, settings = [0, 0, 0, 0], art = null) {
  const { mount } = await import(pathToFileURL(resolve(site, "miri-gpu.js")).href);
  const manifest = JSON.parse(readFileSync(resolve(site, "lumbolt.json"), "utf8"));
  const { width, height } = manifest.canvas;
  manifest.buffers.find(({ name }) => name === "settings").initialData = settings;
  manifest.buffers.find(({ name }) => name === "art").initialData = art;

  let device, format, texture, nextFrame;
  let milliseconds = 0;
  let board = {};
  let pointer = { clientX: width / 2, clientY: height / 2 };
  const listeners = {};
  const context = {
    configure(options) {
      ({ device, format } = options);
      const usage = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC;
      texture = device.createTexture({ size: [width, height], format, usage });
    },
    getCurrentTexture: () => texture,
  };
  const canvas = {
    getContext: () => context,
    addEventListener: (name, listener) => { listeners[name] = listener; },
    removeEventListener() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width, height }),
  };
  globalThis.requestAnimationFrame = (callback) => { nextFrame = callback; return 1; };
  globalThis.cancelAnimationFrame = () => { nextFrame = null; };
  await mount(canvas, manifest, {
    statsBuffer: "board",
    statsHz: 1000,
    onStats: (values) => { board = Object.fromEntries(BOARD.map((name, i) => [name, values[i]])); },
  });

  return {
    width,
    height,
    get board() { return board; },
    /** Moves the pointer to a pixel of the canvas. */
    point(x, y) {
      pointer = { clientX: x, clientY: y };
      listeners.pointermove(pointer);
    },
    /** Presses and releases the button where the pointer is. */
    press() {
      listeners.pointerdown(pointer);
      listeners.pointerup(pointer);
      listeners.click({});
    },
    /** Hands the GPU one frame of `step` seconds. It does not wait for it. */
    frame(step) {
      if (!nextFrame) throw new Error("the game stopped on a fault");
      milliseconds += step * 1000;
      nextFrame(milliseconds);
    },
    /** Waits until the GPU has finished every frame, and `board` shows the last. */
    async settled() {
      await device.queue.onSubmittedWorkDone();
      await new Promise((done) => setTimeout(done, 0));
    },
    /** The picture on the canvas: rows of red, green and blue bytes. */
    async pixels() {
      const rowBytes = Math.ceil((width * 4) / 256) * 256;
      const usage = GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ;
      const buffer = device.createBuffer({ size: rowBytes * height, usage });
      const encoder = device.createCommandEncoder();
      encoder.copyTextureToBuffer({ texture }, { buffer, bytesPerRow: rowBytes }, [width, height]);
      device.queue.submit([encoder.finish()]);
      await buffer.mapAsync(GPUMapMode.READ);
      const source = new Uint8Array(buffer.getMappedRange());
      const [red, blue] = format.startsWith("bgra") ? [2, 0] : [0, 2];
      const pixels = new Uint8Array(width * height * 3);
      for (let y = 0, to = 0; y < height; y++) {
        for (let from = y * rowBytes; to < (y + 1) * width * 3; from += 4, to += 3) {
          pixels[to] = source[from + red];
          pixels[to + 1] = source[from + 1];
          pixels[to + 2] = source[from + blue];
        }
      }
      buffer.destroy();
      return pixels;
    },
  };
}

/** The bytes of a PNG file that shows `pixels`. */
export function png(width, height, pixels) {
  const rows = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    rows.set(pixels.subarray(y * width * 3, (y + 1) * width * 3), y * (width * 3 + 1) + 1);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(rows)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function chunk(name, data) {
  const body = Buffer.concat([Buffer.from(name), data]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, checksum]);
}

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return ~crc >>> 0;
}
