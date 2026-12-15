import { availableParallelism } from "node:os";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    testTimeout: 120_000,
    // The Pyodide suites are CPU-bound and the main process sits idle, so use every core.
    maxWorkers: availableParallelism(),
  },
});
