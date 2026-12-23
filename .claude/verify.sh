#!/usr/bin/env bash
set -e
cd "$(dirname "$0")/.."
cargo fmt --check
cargo fmt --check --manifest-path worker/Cargo.toml
uv run ruff check .
uv run ruff format --check .
git ls-files -z --cached --others --exclude-standard '*.md' | xargs -0 -r uv run mdformat --check
(cd web && bunx astro check --minimumSeverity error)
