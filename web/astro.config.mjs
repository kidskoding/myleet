import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import solidJs from "@astrojs/solid-js";
import { defineConfig } from "astro/config";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const CONTENT = ["playlists", "curriculum", "bank", "guide"].map((d) => ROOT + d);
const RUST = ["crates/core/src", "crates/wasm/src"].map((d) => ROOT + d);
/** The local Worker, set by `just dev`. */
const API = process.env.MYLEET_API;

/** Runs `command()` when a file under `dirs` changes, then reloads the page. */
function rebuildOnChange(server, dirs, command) {
  server.watcher.add(dirs);
  let timer, running = false, again = false;
  const run = () => {
    if (running) return void (again = true);
    running = true;
    const [cmd, ...args] = command();
    const p = spawn(cmd, args, { cwd: ROOT, stdio: ["ignore", "ignore", "inherit"] });
    p.on("error", (e) => server.config.logger.error(`${cmd}: ${e.message}`));
    p.on("close", (code) => {
      running = false;
      if (code === 0) server.ws.send({ type: "full-reload" });
      else server.config.logger.error(`${cmd} ${args.join(" ")} failed (exit ${code})`);
      if (again) (again = false), run();
    });
  };
  server.watcher.on("all", (_event, file) => {
    if (!dirs.some((d) => file.startsWith(d))) return;
    clearTimeout(timer);
    timer = setTimeout(run, 250);
  });
}

// In `astro dev`, editing a playlist, problem, note or the Rust core never needs a restart.
function liveContent() {
  return {
    name: "myleet-live-content",
    apply: "serve",
    configureServer(server) {
      const bin = ROOT + "target/release/myleet";
      rebuildOnChange(server, CONTENT, () => [...(existsSync(bin) ? [bin] : ["cargo", "run", "-q", "--release", "--"]), "export", "web/public/data"]);
      rebuildOnChange(server, RUST, () => ["wasm-pack", "build", "crates/wasm", "--target", "web", "--out-dir", "../../web/src/wasm"]);
      // public/_redirects does this in production.
      server.middlewares.use((req, _res, next) => {
        req.url = req.url.replace(/^\/u\/[^/?]+\/?(?=\?|$)/, "/u/_/");
        next();
      });
    },
  };
}

export default defineConfig({
  site: "https://myleet.dev",
  output: "static",
  outDir: "dist",
  trailingSlash: "ignore",

  // Old route names from before the screens landed.
  redirects: { "/map": "/learn", "/playlists": "/companies", "/review": "/progress#calendar" },

  vite: {
    worker: { format: "es" },
    plugins: [liveContent()],
    // autoRewrite: wrangler puts its own port in redirects such as the one after sign-in.
    // Without a local Worker, borrow production's problem statements: they are public and cached.
    server: { proxy: API ? { "/api": { target: API, autoRewrite: true } } : { "/api/statement": { target: "https://myleet.dev", changeOrigin: true } } },
  },
  integrations: [solidJs()],
});