# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (c) Viacheslav Shynkarenko
#
#   make gate     everything that must pass before a commit (`-j3` runs it in parallel)
#   make serve    build the site and serve it on http://localhost:8000
#
# The compiler is `miri` on PATH. `make MIRI=path/to/miri`, or a git-ignored
# local.mk that sets MIRI, uses another one.

MIRI ?= miri
DENO ?= deno
PORT ?= 8000
# A folder with the songs and the recorded sounds of the game, which are not published
# here: see web/music.js and web/sound.js.
AUDIO ?=
-include local.mk

SOURCES := $(shell find src -name '*.mi')
BUNDLE := build/lumbolt
SITE := build/site
# Safari cannot tell which `select` the first of these calls. The second gives the same.
# TODO: copy the bundle as it is when the compiler writes a conversion Safari accepts.
CAST := select(i32(t), -2147483648, t < -2147483648.0)
SAFE_CAST := i32(max(t, -2147483648.0))

.PHONY: gate fmt check test build smoke serve skills

gate: check test smoke

fmt:
	@for file in $(SOURCES); do $(MIRI) fmt $$file || exit 1; done

# Canonical layout, and no errors or warnings.
check:
	@for file in $(SOURCES); do \
		$(MIRI) fmt --check $$file || exit 1; \
		report=$$($(MIRI) check $$file --format json) || { echo "$$report"; exit 1; }; \
		echo "$$report" | grep -q '"diagnostics": \[\]' || { echo "$$report"; exit 1; }; \
	done

test:
	$(MIRI) test --dir src --verify-mir

build:
	@mkdir -p $(BUNDLE) $(SITE)
	$(MIRI) build --release --target web-gpu --out $(BUNDLE) src/lumbolt.mi
	cp web/* $(BUNDLE)/miri-gpu.js $(SITE)/
	sed 's/$(CAST)/$(SAFE_CAST)/g' $(BUNDLE)/lumbolt.json > $(SITE)/lumbolt.json
	@rm -rf $(SITE)/audio && mkdir $(SITE)/audio
	@echo '[]' > $(SITE)/audio/songs.json && echo '{}' > $(SITE)/audio/sounds.json
	$(if $(AUDIO),cp $(AUDIO)/* $(SITE)/audio/)

# Needs Deno and a GPU.
smoke: build
	$(DENO) run --allow-read --unstable-webgpu tools/smoke.mjs $(SITE)

serve: build
	python3 -m http.server --bind localhost --directory $(SITE) $(PORT)

# The compiler's own guides for coding agents, matching the compiler in use.
skills:
	$(MIRI) skill install --force
	$(MIRI) skill install --force --agent agents
