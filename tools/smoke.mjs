// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) Viacheslav Shynkarenko

// Runs the built game on the GPU without a browser and checks the picture:
//
//   deno run --allow-read --unstable-webgpu tools/smoke.mjs build/site [frames]
//
// Every channel must be a finite number, every pixel opaque, and the picture
// must not be one flat colour. A kernel that stops on a fault fails the run.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import process from "node:process";
import { pathToFileURL } from "node:url";

const site = resolve(process.argv[2] ?? "build/site");
const frames = Number(process.argv[3] ?? 3);

const { runHeadless } = await import(pathToFileURL(`${site}/miri-gpu.js`).href);
const manifest = JSON.parse(readFileSync(`${site}/afkade.json`, "utf8"));
const { values } = await runHeadless(manifest, { frames });

const { width, height } = manifest.canvas;
const problems = [];
if (values.length !== width * height * 4) {
  problems.push(`expected ${width}x${height} RGBA pixels, got ${values.length} values`);
}
if (!values.every(Number.isFinite)) problems.push("a channel is not a finite number");
if (values.some((value, i) => i % 4 === 3 && value !== 1)) problems.push("a pixel is not opaque");
if (values.every((value, i) => value === values[i % 4])) problems.push("the picture is one flat colour");

if (problems.length > 0) {
  console.error(`smoke: ${problems.join("; ")}`);
  process.exit(1);
}
console.log(`smoke: ${frames} frames at ${width}x${height}, ok`);
