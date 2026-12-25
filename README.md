# Afkade

**An arcade game that runs on your GPU, written in the Miri programming language.**

[![CI](https://github.com/miri-lang/afkade/actions/workflows/ci.yml/badge.svg)](https://github.com/miri-lang/afkade/actions/workflows/ci.yml)

Afkade is a browser game in the making. The plan is a short, solo survival
round against a horde, where every enemy, projectile, collision and pixel is
computed by [Miri](https://miri-lang.org) kernels on state that stays on the
GPU. There is nothing to install: it runs in a browser with WebGPU.

**Status: just started.** What is here today is the ground the game is built
on: an empty arena lit by a lamp that follows your pointer, and the build,
tests and checks around it. There is no game to play yet.

## What the code looks like

Miri is a statically typed, natively compiled programming language with
first-class GPU programming. This is the heart of
[`src/afkade.mi`](src/afkade.mi), which draws the arena:

```miri
gpu var paint = Array<f32, PIXELS * CHANNELS>()

gpu frame
    forall pixel in 0..PIXELS
        let x = pixel % WIDTH
        let y = pixel / WIDTH
        // The lamp waits in the middle until the pointer arrives.
        let lamp_x = frame.mouse_x if frame.hovering else 0.5
        let lamp_y = frame.mouse_y if frame.hovering else 0.5
        let dx = x as f32 - lamp_x * WIDTH as f32
        let dy = y as f32 - lamp_y * HEIGHT as f32
        let lamp = falloff(sqrt(dx * dx + dy * dy), LAMP_RADIUS)
        ...
```

`gpu var` puts the picture in GPU memory. `gpu frame` runs its body on every
display frame, and `forall` gives each pixel a thread of its own. There is no
shader file and no copying between processor and GPU to write: the compiler
derives both from this source.

`falloff` is an ordinary function in [`src/light.mi`](src/light.mi). The
kernel calls it on the GPU, and [its tests](src/light_test.mi) call the same
function on the CPU:

```miri
@test
fn a_light_is_brightest_at_its_centre()
    assert_eq(falloff(0.0, 100.0), 1.0)
```

## Run it

Build the Miri compiler at the commit this repository is written against. You
need `git`, `make` and the build tools listed in the
[compiler's README](https://github.com/miri-lang/miri).

```bash
git clone https://github.com/miri-lang/afkade.git
git clone https://github.com/miri-lang/miri.git
git -C miri checkout "$(cat afkade/.miri-version)"
make -C miri install        # links the compiler as ~/.local/bin/miri
```

Then:

```bash
cd afkade
make serve                  # http://localhost:8000
```

## Work on it

| Command | What it does |
|---|---|
| `make gate` | Everything below except `serve`. Run it before a commit. |
| `make check` | Formatting, errors and warnings. |
| `make test` | The tests, on the CPU. |
| `make smoke` | Builds the game, runs it on the GPU without a browser and checks the picture. Needs [Deno](https://deno.com). |
| `make serve` | Builds the site and serves it locally. |

```
src/        the game, in Miri
web/        the page around it: canvas, messages, styling
tools/      the headless picture check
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

The art, the lettering, the logo and the name "Afkade" are not part of that. All rights to
them are [reserved](LICENSES/LicenseRef-Afkade-Art.txt): play with them here, show the game in
pictures and videos, and bring your own art for a game of your own.
[web/ART.md](web/ART.md) says where the art comes from, and [web/FONTS.md](web/FONTS.md) does
the same for the two fonts.

Reports and ideas are welcome as [issues](https://github.com/miri-lang/afkade/issues). Pull
requests are not taken for now.
