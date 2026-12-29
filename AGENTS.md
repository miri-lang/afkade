# Agent guide for Lumbolt

Lumbolt is a browser arcade game written in the
[Miri programming language](https://miri-lang.org). Two things are being made
here at once: a game people want to play, and an example of what a real Miri
project looks like. Every file is read as both.

## 1. Before you write any Miri

Miri is not a dialect of a language you already know. Written from memory of
other languages, it does not compile. The compiler ships its own guides for
agents, and they match the compiler they came from:

```bash
make skills        # writes .claude/skills/ and .agents/skills/
```

- `miri-lang`: syntax, types, the traps, the check, fix and test loop. Read it
  before any `.mi` file.
- `miri-gpu`: `forall`, `gpu frame`, residency, atomics, frame inputs. Most of
  this repository is kernels, so read it too.
- `miri-testing`: before a test file.

Run `make skills` again whenever the compiler changes. Then ask the compiler
instead of guessing:

```bash
miri view --type Array --public                # what can be called on a type
miri view system.math --outline --public       # what a module offers
miri explain MER_TYP_002                       # the rule behind a diagnostic
miri check src/lumbolt.mi --format json        # errors, with repairs
miri fix src/lumbolt.mi --apply --yes          # apply the recorded repairs
```

The compiler is `miri` on `PATH`, or whatever `local.mk` sets `MIRI` to. Use
the commit in `.miri-version`; CI does.

## 2. What goes where

| Path | What it holds |
|---|---|
| `src/lumbolt.mi` | The program: device buffers, seed kernels, the `gpu frame` block. |
| `src/fields.mi` | What those buffers hold: the types of their elements, and a name for each number of the rest. |
| `src/<topic>.mi` | Functions the kernels call, one topic per file, imported with `use local.<topic>`. |
| `src/<topic>_test.mi` | Their tests. |
| `web/` | The page around the game. |
| `tools/` | Scripts the gate runs. |
| `docs/` | The picture in the README. |
| `build/` | Output. Never committed. |

**The boundary.** Simulation, collision, spawning and rendering are Miri,
always. When Miri cannot do something the game needs, that is a finding (§5),
never a reason to move the work into JavaScript.

| The page | The kernels |
|---|---|
| The arcade machine around the screen, its coin, the way in and back | Whether anybody is at the screen, and what it plays by itself when not |
| The keyboard and fingers, as hands that move the pointer | Where the ship flies, and what a press does |
| Pausing | Everything that moves |
| The words over the picture | Where a card is, what it offers, which one was picked |
| Sounds, chosen from how `board` changed | When a chain grows, a plate breaks, a wave ends |
| Music, from the start of a run to its end | When a run starts, pauses for a choice and ends |
| Storage: best score, sound on or off | The score |
| Calls to a leaderboard | Everything that is drawn on the canvas |

They meet in four places only:

- `settings`, a buffer the page fills once, before the first frame: a seed,
  whether the player asked for less motion, the ship flown last time, and whether the
  screen is a touch screen.
- The pointer, which the driver hands to every frame. The page keeps it off the screen
  until a coin is in, and the game shows its title once it has arrived.
- `art`, a buffer the page fills once with the pixels of `web/art.webp` and of one more
  sheet for each map. It decodes the pictures and nothing more: the kernels decide what is drawn from it, and where.
- `board`, a buffer the page reads some 20 times a second. It is a few frames
  old when it arrives, so nothing in the game may wait for the page.

**No engine.** Write what this game needs. Something reusable leaves as a
kernel or a function, not as a framework layer.

## 3. Writing Miri well

- The code is what a fluent author would write: minimal, and obvious to read.
- Choosing one of a few values is an early return for each: `if kind == BRUTE: return 0.75`.
  One value for each number, counted from 0, is a table: `KIND_SIZE[kind]`. A `match` is for
  what its arms can name: literals, the variants of an enum. A constant is none of these, so
  `_ if kind == BRUTE` is an `if` in disguise. A `Map` is for the CPU: no kernel can hold one.
- Full words for names: `lamp_radius`, not `lr`. `x`, `y`, `dx`, `dy` are fine.
  `snake_case` for functions and variables, `UpperCamelCase` for types,
  `SCREAMING_SNAKE_CASE` for constants.
- A number with a meaning is a named constant.
- Keep arithmetic that can be wrong in plain functions, where a CPU test can
  reach it. Keep kernels thin around them.
- Inside `gpu frame` every `forall` is one-dimensional: derive `x` and `y` from
  the index.
- A kernel does one thing. What only one thread decides is a `forall i in 0..1` for each
  topic: it changes `run_b` in place and finds what the topics above it decided.
- A place, a speed and a direction are each one `Vec2<f32>`, never an `x` and a `y` of their
  own: `drone.place + drone.speed * step`. `src/places.mi` has the arithmetic they share.
- A function with several results returns one value that holds them: a vector for a colour or
  a place, a type of its own for the rest.
- Fields that belong together are a type of their own inside the larger one.
- Device buffers hold 32-bit numbers, vectors of them, and types with up to 32 of them,
  those of the types inside counted too.
  `bool` and 64-bit elements do not run on the web.
- Every source file, in any language, opens with the two lines the others carry:
  the SPDX licence and the copyright. A Miri file with something to explain says
  it in a comment below them and above its `use` lines: what it does, which
  buffers and passes it has.
- A comment says why, never what the next line does. No banners, no commented
  out code.
- A function meant to be called from another file has a `///` contract.

**Show only what was measured.** A number on the screen, in the README or on
the page (entities, frame time, frame rate) comes from a measurement on named
hardware. A goal is called a goal.

## 4. The gate

```bash
make fmt           # canonical layout
make -j3 gate      # check, test, build, smoke
```

- `make check` allows no warnings.
- `make test` runs the tests on the CPU. One behaviour per test, named as a
  sentence. Every test can fail.
- `make smoke` plays the built game on this machine's GPU without a browser: a
  blind pilot flies the first wave and its finale, picks its upgrades, loses the
  second wave twice, once for another coin, and starts again. It needs Deno. CI has no GPU and skips it, so a
  green CI run does not cover it. The pilot never gets past the second wave, so
  the Grounder, the train and the endless waves are checked by eye.
- A visual change is also looked at: `make serve`, then a browser. Safari compiles the
  kernels in its own way, so a change to them is looked at there too.
- How a run feels is in `src/tuning.mi`. Change a number there, not in a kernel.

## 5. When Miri gets in the way

The game is also a test of the language. A natural program that is refused,
crashes, hangs or gives a wrong answer is a finding, and it is worth more than
the feature it interrupted.

1. **Make sure it is the compiler.** Reduce it to a few lines that fail on
   their own, outside this repository.
2. **Report it before working around it**, in the same session, in the
   maintainer's task tracker. Without access to that, open an issue on
   [the compiler's repository](https://github.com/miri-lang/miri/issues).
   Give the repro, what happens, what should happen, and the compiler commit.
3. **Then write it differently, so the game can move.** Keep the workaround
   small, and mark it with a comment that says what to do once the language is
   fixed: `// TODO: use a bit shift when kernels have it.` Never put a
   task id or a link to the tracker in it.
4. **A missing feature is reported too**, as what the game needs to do and why
   today's language cannot, not as a proposed syntax. Where the code would be better with it,
   a `TODO` says what is missing and what changes then, so `grep -rn TODO src web` finds the
   places once the language has it.

## 6. Planning and landing

Work is planned in the maintainer's task tracker. There is no roadmap, plan or
TODO file here, and none is to be created. Task ids and planning vocabulary do
not appear in files or commit messages.

1. The gate is green.
2. Stage the files you touched by name. Never `git add -A` or `git add .`.
3. Read `git diff --cached --stat` and account for every file.
4. Commit with an emoji and a conventional prefix, and a body that says why
   where the subject does not: `✨ feat:`, `🐛 fix:`, `📋 docs:`, `🔧 chore:`.

Moving `.miri-version` to a newer compiler is a commit of its own, with the
gate run on that compiler.

## 7. This repository is public

Everything tracked is published the moment it is pushed.

- No credentials, account names, hosting or database details. How the site is
  deployed is not described here.
- No agent transcripts, session logs or tool output.
- No absolute paths under a home directory.
- No comparisons with other languages by name.
- Art, fonts and sound are committed only with their origin and licence recorded. For the
  art that is `web/ART.md`; all rights to it are reserved, unlike the code. For the
  fonts it is `web/FONTS.md`.
- The code is AGPL-3.0-only, with one copyright holder. Take in no code, art or sound made
  by others, copied or contributed, unless the maintainer has agreed to it and its licence.
- The songs and the recorded sounds are not here: their licence does not let others download
  them from a repository. `make build AUDIO=folder` adds them to a build, and `web/music.js`
  and `web/sound.js` say what the folder holds. Without them the game has no music and makes
  its most important sounds itself, and that has to keep working.
