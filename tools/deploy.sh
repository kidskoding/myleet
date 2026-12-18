#!/usr/bin/env bash
# Builds the site and deploys production. Workers Builds runs it on every push to master
# (Settings > Build: root directory `worker`, deploy command `bash ../tools/deploy.sh`).
# Its image has bun and uv but no Rust, so the Rust tools are installed first; in the devenv
# shell they are already on PATH and those steps are skipped.
set -euo pipefail
cd "$(dirname "$0")/.."

if ! command -v cargo >/dev/null; then
  curl -sSf https://sh.rustup.rs | sh -s -- -y --profile minimal --default-toolchain none
fi
export PATH="$HOME/.cargo/bin:$PATH"
if command -v rustup >/dev/null; then
  rustup toolchain install # reads rust-toolchain.toml
fi

if ! command -v just >/dev/null || ! command -v wasm-pack >/dev/null || ! command -v worker-build >/dev/null; then
  curl -L --proto '=https' --tlsv1.2 -sSf \
    https://raw.githubusercontent.com/cargo-bins/cargo-binstall/main/install-from-binstall-release.sh | bash
  # worker-build must match the worker crate in worker/Cargo.lock
  cargo binstall -y --locked just wasm-pack worker-build@0.9.0
fi

just web-build

cd worker
bun install --frozen-lockfile
bunx wrangler d1 migrations apply DB --remote
bunx wrangler deploy
