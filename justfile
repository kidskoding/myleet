# list recipes
default:
    @just --list

# every check CI runs (.github/workflows/ci.yml); run before pushing
ci: ci-rust ci-web ci-content ci-python

ci-rust:
    cargo fmt --check
    cargo clippy --workspace --all-targets -- -D warnings
    cargo test --workspace
    cargo check -p myleet-core -p myleet-wasm --target wasm32-unknown-unknown
    cargo fmt --check --manifest-path worker/Cargo.toml
    cargo clippy --manifest-path worker/Cargo.toml --all-targets -- -D warnings
    cargo clippy --manifest-path worker/Cargo.toml --target wasm32-unknown-unknown -- -D warnings
    cargo test --manifest-path worker/Cargo.toml

ci-web: web-build
    cd web && bun run test

ci-content:
    cargo run --release -- validate
    cargo run --release -- check --solutions

ci-python:
    uv run ruff check .
    uv run ruff format --check .
    uv run ty check
    uv run pytest
    git ls-files -z --cached --others --exclude-standard '*.md' | xargs -0 -r uv run mdformat --check

# what tools/deploy.sh builds, without deploying (needs worker-build)
cd-check: web-build
    cd worker && bun install --frozen-lockfile && bunx wrangler deploy --dry-run

# write the catalog JSON the web app loads into web/public/data
export:
    cargo run --release -- export web/public/data

# build the browser bindings into web/src/wasm (needs wasm-pack and the wasm32 target)
wasm:
    wasm-pack build crates/wasm --target web --out-dir ../../web/src/wasm

# web app dev server, after fresh catalog data and wasm bindings
web-dev: export wasm
    cd web && bun install --frozen-lockfile && bun run dev

# Signed in as the demo learner (tools/demo/seed.py, reset on every run). Pages, styles and content
# update in a moment, Rust in worker/ and crates/ once it recompiles. New migrations and .dev.vars
# edits need a rerun. Sign out to test as a guest; the sign-in page then offers the demo learner
# again, and with no email key sign-in codes print here. Fire the LeetCode cron with:
#   curl -X POST 'http://localhost:8788/cdn-cgi/local/explorer/api/local/scheduled?worker=myleet' -H 'content-type: application/json' -d '{"cron":"0 */3 * * *"}'
#
# the whole site and API on http://localhost:8787 with a local database, live-reloading on edits
dev: _port-free export wasm _demo-db (_open-demo "8788")
    # Astro serves the pages on 8787 and passes /api to the Worker on 8788. --local-upstream keeps
    # the browser's Origin; without it the Worker refuses every write as cross-site.
    # --ignore-lock keeps Astro in the foreground when a coding agent runs this.
    mkdir -p worker/.wrangler/no-assets
    (cd worker && exec bunx wrangler dev --port 8788 --assets .wrangler/no-assets --local-upstream localhost:8787) & trap "kill $!" EXIT; cd web && MYLEET_API=http://localhost:8788 bun run dev --port 8787 --ignore-lock

# like dev, but serves the built site as production does (service worker, 404 page, caching); no live reload
dev-built: _port-free web-build _demo-db _open-demo
    # A private copy, so a rebuild of web/dist (CI checks, another session) can't pull files out
    # from under the running server.
    rm -rf worker/.wrangler/site && cp -r web/dist worker/.wrangler/site
    cd worker && bunx wrangler dev --port 8787 --assets .wrangler/site --local-upstream localhost:8787

# Astro would quietly move to the next free port, where sign-in fails
_port-free:
    @! curl -s -o /dev/null http://localhost:8787 || (echo "Port 8787 is in use. Stop the other just dev first."; exit 1)

_demo-db: export
    cd web && bun install --frozen-lockfile
    cd worker && bun install --frozen-lockfile && ([ -f .dev.vars ] || cp .dev.vars.example .dev.vars) && bunx wrangler d1 migrations apply DB --local
    uv run python tools/demo/seed.py web/public/data/catalog.json worker/.wrangler/demo.sql
    cd worker && bunx wrangler d1 execute DB --local --file .wrangler/demo.sql

# api: the port to wait on, so the page opens once the Worker is up
_open-demo api="8787":
    (until curl -sf -o /dev/null http://localhost:{{api}}/api/auth/providers; do sleep 1; done; xdg-open http://localhost:8787/api/auth/demo >/dev/null 2>&1 || open http://localhost:8787/api/auth/demo) &

# static site in web/dist (type check + build), after fresh catalog data and wasm bindings
web-build: export wasm
    cd web && bun install --frozen-lockfile && bun run build
