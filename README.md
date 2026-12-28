# Lumbolt

**An arcade game that runs on your GPU, written in the Miri programming language.**

[![CI](https://github.com/miri-lang/lumbolt/actions/workflows/ci.yml/badge.svg)](https://github.com/miri-lang/lumbolt/actions/workflows/ci.yml)

[![The Undercity on the screen of the arcade machine: one spark has set off a chain of 1,388 drones, and its lightning branches over the canal](docs/screenshot.webp)](https://lumbolt.com)

[Miri](https://miri-lang.org) is a general-purpose compiled language with GPU
programming built in.

**Play it at [lumbolt.com](https://lumbolt.com).** Then build a small one yourself:
[this tutorial](https://miri-lang.org/docs/game/) starts from nothing, and has a prompt for
your coding agent if you would rather not write the code.

Lumbolt is a browser game in the making. Thousands of drones chase you through
the night, and where you fly decides how tightly they pack. Stay close to them to build up charge, then press: a spark
jumps from drone to drone until it meets a gap.

A run is six waves of 60 seconds. Each ends in a finale that lights whatever you
have gathered, and the bigger the crowd, the more upgrades you pick for the next
wave: sparks that leap over gaps, a mine that waits for your next discharge, an
undertow that pulls the crowd in. Clear all six and the waves go on, each harder
than the one before, until the swarm gets you. A run has three coins: one to
start, and two to try a lost wave of the first six again.

The run leads through three places, two waves in each, all with drones and a danger of its own. A
freight train cuts through the crowd in Halcyon Yard. In Glass Dunes a hot beam hunts
you, and you can drag it through the swarm. The canals of The Undercity carry a spark
far, until lightning runs through them on its own.

Four ships are there to choose from, each with an upgrade of its own. The crowd is not
all alike either: Cells burst and carry a chain over gaps, Insulators stop it, and a
Brute has to be lit twice.

Every drone, collision, spark and pixel is computed by
[Miri](https://miri-lang.org) code running on the GPU, on state that stays
there. There is nothing to install: it runs in a browser with WebGPU.

**Status: a prototype.** A full run can be played, in three places so far. It is
played with a mouse, with the keyboard, or with two thumbs on a tablet.

## What the code looks like

This is how [`src/lumbolt.mi`](src/lumbolt.mi) finds out which drones are near
each other, on every frame:

```miri
gpu var first = Array<Atomic<i32>, CELLS>()
gpu var next = Array<i32, DRONES>()

gpu frame
    forall cell in 0..CELLS
        atomic_exchange(first, cell, NOBODY as i32)

    forall i in 0..DRONES
        let at = i * DRONE_FIELDS
        let burn = drone_a[at + BURN]
        let cell = cell_at(drone_a[at + X], drone_a[at + Y])
        next[i] = NOBODY as i32
        if burn >= 0.0: next[i] = atomic_exchange(first, cell, i as i32)
```

`gpu var` puts an array in GPU memory. `gpu frame` runs its body on every
display frame, and `forall` gives each drone a thread of its own. All of them
add themselves to the list of their grid cell at the same time, and the atomic
exchange keeps every list whole. There is no shader file and no copying between
processor and GPU to write: the compiler derives both from this source.

The rules are ordinary functions, such as this one in
[`src/swarm.mi`](src/swarm.mi). The GPU code calls it on the GPU, and
[its tests](src/swarm_test.mi) call the same function on the CPU:

```miri
fn passes_spark(burning f32, distance f32, gap f32) bool
    burning >= SPARK_DELAY and burning < SPARK_SECONDS and distance < gap

@test
fn a_gap_stops_a_spark()
    assert(not passes_spark(SPARK_DELAY, SPARK_GAP, SPARK_GAP))
```

## Run it

Build the Miri compiler at the commit this repository is written against. You
need `git`, `make` and the build tools listed in the
[compiler's README](https://github.com/miri-lang/miri).

```bash
git clone https://github.com/miri-lang/lumbolt.git
git clone https://github.com/miri-lang/miri.git
git -C miri checkout "$(cat lumbolt/.miri-version)"
make -C miri install        # links the compiler as ~/.local/bin/miri
```

Then:

```bash
cd lumbolt
make serve                  # http://localhost:8000
```

## Work on it

| Command | What it does |
|---|---|
| `make gate` | Everything below except `serve`. Run it before a commit. |
| `make check` | Formatting, errors and warnings. |
| `make test` | The tests, on the CPU. |
| `make smoke` | Builds the game and plays it on the GPU without a browser: a wave, an upgrade, a loss, another coin, a new run. Needs [Deno](https://deno.com). |
| `make serve` | Builds the site and serves it locally. |

```
src/        the game, in Miri
web/        the page around it: the arcade machine, words, sound, music, styling, fonts, and the art
tools/      the player for the smoke check
```

The rule that keeps this a Miri program: simulation, collision, spawning and
rendering are written in Miri. JavaScript holds only the page around the game.

[AGENTS.md](AGENTS.md) is the guide to working here. It is written for coding
agents and reads just as well for people.

## About Miri

- Website and documentation: [miri-lang.org](https://miri-lang.org)
- The compiler: [github.com/miri-lang/miri](https://github.com/miri-lang/miri)
- Tested example programs: [Miri Algorithms](https://github.com/miri-lang/miri-algorithms)

## License

Copyright (c) Viacheslav Shynkarenko.

The code is free software under the [GNU AGPL, version 3](LICENSE). You may use it, change it
and share it. If you publish a changed version, also as a website, you publish its source
code under the same licence.

The art, the lettering, the logo and the name "Lumbolt" are not part of that. All rights to
them are [reserved](LICENSES/LicenseRef-Lumbolt-Art.txt): play with them here, show the game in
pictures and videos, and bring your own art for a game of your own.
[web/ART.md](web/ART.md) says where the art comes from, and [web/FONTS.md](web/FONTS.md) does
the same for the two fonts.

Reports and ideas are welcome as [issues](https://github.com/miri-lang/lumbolt/issues). Pull
requests are not taken for now.
