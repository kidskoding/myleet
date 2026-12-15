// What the Python bridge calls: one entry point for functions, constructors and methods.
// `invoke` takes and returns JSON (see bridge.py). `fast` is the same call for primitive
// arguments: it returns a primitive answer as is, and anything else (an error, printed output,
// a list or a node, a blown budget) as a non-primitive marker with the JSON reply in `last`.
export interface Target {
  invoke(kind: "call" | "new" | "method", name: string, handle: number, payload: string): string;
  fast(kind: "call" | "new" | "method", name: string, handle: number, ...args: unknown[]): unknown;
  last: string;
  /** Starts a test's clock. `budgetMs` applies to `test_large_*` tests only. */
  startTest(name: string, budgetMs: number | null): void;
}
