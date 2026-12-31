#!/usr/bin/env bash
# sandbox.sh -- builds the loft that runs in a page (`wasm`), and the rows of
# the demo it starts with, into a directory.
#
#   scripts/sandbox.sh [DIR]   # ts/studio/.sandbox by default
#
# `npm run studio` runs it at every start, and CI, for what a page cannot use
# to be found before somebody opens one. `pd sandbox build` refuses Loft's own;
# the rest is roster's that only a process has, as its docs/apps.md says.
set -euo pipefail

cd "$(dirname "$0")/.."
out=${1:-ts/studio/.sandbox}

go tool pd sandbox build -o "$out" \
	--deny github.com/lesomnus/roster/cli/... \
	--deny github.com/lesomnus/roster/internal/native/... \
	--deny github.com/lesomnus/roster/internal/ent/migrate \
	.
go run ./wasm/demo "$out/demo.sql"
