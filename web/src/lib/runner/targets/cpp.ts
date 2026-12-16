// The learner's C++, compiled to WebAssembly in the runner worker by clang (YoWASP's build,
// loaded from the CDN on first use) and called by the Python tests through `bridge.py`.
// runtime.h reads the bridge's JSON straight into the types the learner's code takes; this
// file generates the node structs and the dispatch that runtime.h needs for one problem.

import type { Design, Fn, NodeClass, Spec } from "../../langs/spec";
import { cppName, cppNodeStruct, cppType, isCharGrid } from "./cpp-types";
import RUNTIME from "./cpp/runtime.h?raw";
import STDCPP from "./cpp/stdc++.h?raw";
import type { BuildProgress } from "../types";
import type { Target } from "./target";

export const CLANG_VERSION = "22.0.0-git20695-13";
const CLANG_URL = `https://cdn.jsdelivr.net/npm/@yowasp/clang@${CLANG_VERSION}/gen/bundle.js`;

const PRE = (spec: Spec) =>
  [
    "#pragma once",
    '// libc++ reports a failed hardening check (an index past the end) through this, defined in the runtime.',
    'extern "C" [[noreturn]] void myleet_abort(const char* format, ...) __attribute__((format(printf, 1, 2)));',
    '#include "bits/stdc++.h"',
    "using namespace std;",
    ...spec.nodes.map((n) => cppNodeStruct(n, "  ")),
    "",
  ].join("\n");

function nodeType(n: NodeClass): string {
  const read = n.fields.map((f) => `    if (f == "${f.name}") return p->${f.name} = Conv<std::decay_t<decltype(p->${f.name})>>::read(P), true;`);
  const write = n.fields.map((f) => `    W.key("${f.name}");\n    Conv<std::decay_t<decltype(p->${f.name})>>::write(W, p->${f.name});`);
  return [
    `template <> struct NodeType<${n.name}> {`,
    `  static constexpr const char* name = "${n.name}";`,
    `  static ${n.name}* make() { return new ${n.name}(); }`,
    `  static void write_fields(Writer& W, const ${n.name}* p) {`,
    ...write,
    "  }",
    "  static bool read_field(void* node, const std::string& f, Parser& P) {",
    `    auto* p = (${n.name}*)node;`,
    ...read,
    "    return false;",
    "  }",
    "};",
  ].join("\n");
}

const arity = (cls: string, method: string, n: number) =>
  `    static_assert(std::tuple_size_v<Method<decltype(&${cls}::${method})>::Args> == ${n}, "${method} should take ${n} parameter${n === 1 ? "" : "s"}, like the starter code");`;

function callFunction(f: Fn): string {
  const m = cppName(f.name);
  return [`  if (kind == 0 && name == "${f.name}") {`, arity("Solution", m, f.params.length), "    Solution s;", `    return call(&s, &Solution::${m}, P);`, "  }"].join("\n");
}

function construct(d: Design): string {
  const locals = d.init.map((p, i) => `    ${cppType(p.ty, isCharGrid(p))} a${i} = read_arg<${cppType(p.ty, isCharGrid(p))}>(P, kept[${i}]);`);
  const args = d.init.map((_, i) => `a${i}`).join(", ");
  const deep = d.init.some((p) => p.ty.k === "list" || p.ty.k === "node" || (p.ty.k === "opt" && p.ty.of.k === "node"));
  const back = deep
    ? `      W.key("a");\n      W.s += '[';\n${d.init.map((_, i) => `${i ? "      W.s += ',';\n" : ""}      write_arg(W, a${i}, kept[${i}]);`).join("\n")}\n      W.s += ']';`
    : "";
  const sep = d.init.map((_, i) => (i ? "    P.expect(',');" : "")).filter(Boolean);
  return [
    `  if (kind == 1 && name == "${d.name}") {`,
    `    const void* kept[${d.init.length + 1}] = {};`,
    "    P.expect('[');",
    ...locals.flatMap((l, i) => (sep[i - 1] ? [sep[i - 1]!, l] : [l])),
    "    P.expect(']');",
    '    if (failed()) return "";',
    "    double t0 = myleet_now();",
    `    auto* o = new ${d.name}(${args});`,
    "    used_ms += myleet_now() - t0;",
    "    flush();",
    `    int h = keep(o);`,
    `    kinds.push_back("${d.name}");`,
    "    return reply([&](Writer& W) {",
    '      W.key("h");',
    "      W.s += std::to_string(h);",
    ...(back ? [back] : []),
    "    });",
    "  }",
    ...d.methods.map((m) => {
      const c = cppName(m.name);
      return [
        `  if (kind == 2 && name == "${m.name}" && kind_of(handle) == "${d.name}") {`,
        arity(d.name, c, m.params.length),
        `    return call((${d.name}*)handles[handle], &${d.name}::${c}, P);`,
        "  }",
      ].join("\n");
    }),
  ].join("\n");
}

/** The harness after the learner's code: node types and the dispatch for this problem. */
function harness(spec: Spec): string {
  return [
    '#include "myleet_pre.h"',
    '#include "solution.cpp"',
    "#undef int",
    '#include "myleet_runtime.h"',
    "namespace myleet {",
    ...spec.nodes.map(nodeType),
    "inline std::vector<std::string> kinds;",
    'inline std::string kind_of(int h) { return h >= 0 && (size_t)h < kinds.size() ? kinds[h] : ""; }',
    "}  // namespace myleet",
    "std::vector<myleet::TypeInfo>& myleet::types() {",
    "  static std::vector<TypeInfo> t = {",
    ...spec.nodes.map(
      (n) =>
        `    {"${n.name}", []() -> void* { return NodeType<${n.name}>::make(); }, &NodeType<${n.name}>::read_field, sizeof(${n.name}), std::is_trivially_copyable_v<${n.name}>},`,
    ),
    "  };",
    "  return t;",
    "}",
    "std::string myleet_dispatch(int kind, const std::string& name, int handle, myleet::Parser& P) {",
    "  using namespace myleet;",
    ...spec.functions.map(callFunction),
    ...spec.designs.map(construct),
    '  fail("NameError", name + " is not defined. Keep the name from the starter code");',
    '  return "";',
    "}",
    "",
  ].join("\n");
}

export interface CppFiles {
  [name: string]: string | CppFiles;
}

/** Every file clang sees for one compile. */
export function cppFiles(code: string, spec: Spec): CppFiles {
  return {
    "solution.cpp": code,
    "myleet_pre.h": PRE(spec),
    "myleet_runtime.h": RUNTIME,
    "harness.cc": harness(spec),
    bits: { "stdc++.h": STDCPP },
  };
}

export const CPP_FLAGS = [
  "-std=c++20",
  "-O2",
  "-fno-exceptions",
  "-mexec-model=reactor",
  // A vector or string index out of range stops with a message, as LeetCode's sanitizer does.
  "-D_LIBCPP_HARDENING_MODE=_LIBCPP_HARDENING_MODE_EXTENSIVE",
  "-D_LIBCPP_ASSERTION_SEMANTIC=_LIBCPP_ASSERTION_SEMANTIC_ENFORCE",
  "-fexperimental-library",
  "-D_LIBCPP_VERBOSE_ABORT(...)=::myleet_abort(__VA_ARGS__)",
  // So is a null dereference or an int overflow; runtime.h names each one.
  "-fsanitize=null,signed-integer-overflow,shift,bounds,return",
  "-fsanitize-minimal-runtime",
  // LeetCode won't compile a function that can end without returning its value either.
  "-Werror=return-type",
  "-Wl,-z,stack-size=8388608",
  "-Wl,--stack-first",
  "-I.",
];

/** The first error clang reported, as the learner should read it. */
export function compileError(stderr: string): string {
  const errors = stderr
    .split("\n")
    .map((l) => /^(?:\.\/)?([\w./+-]+):(\d+):\d+: (?:fatal )?error: (.*)$/.exec(l))
    .filter((m): m is RegExpExecArray => m !== null)
    .map(([, file, line, msg]) => ({ file: file!, line: line!, msg: msg! }));
  // An unclosed brace in the learner's code also breaks the runtime after it; their own line says why.
  const own = errors.filter((e) => e.file === "solution.cpp");
  const cause = own.find((e) => !/^missing '\}' at end of definition/.test(e.msg)) ?? own[0];
  if (cause) return `CompileError: ${cause.msg} (line ${cause.line})`;
  const first = errors[0];
  if (!first) return `CompileError: ${stderr.split("\n").find((l) => l.trim()) ?? "clang failed"}`;
  const assert = /static assertion failed(?: due to requirement '.*')?: (.*)$/.exec(first.msg);
  if (assert) return `CompileError: ${assert[1]}`;
  const note = /^(?:\.\/)?solution\.cpp:(\d+):\d+: note/m.exec(stderr);
  return `CompileError: ${first.msg}. Keep the names and parameter types from the starter code${note ? ` (line ${note[1]})` : ""}`;
}

type RunClang = (args: string[] | null, files: CppFiles, opts: Record<string, unknown>) => Promise<CppFiles>;
type Progress = { totalLength: number; doneLength: number };
let clang: Promise<RunClang> | undefined;
let clangUrl = CLANG_URL;
const listeners = new Set<(p: BuildProgress) => void>();

/** Tests load the npm package from disk instead of the CDN. */
export function useClang(url: string): void {
  clangUrl = url;
  clang = undefined;
}

// clang's own first step drops fetchProgress, so its resources are fetched up front with it.
function loadClang(onProgress?: (p: BuildProgress) => void): Promise<RunClang> {
  if (onProgress) listeners.add(onProgress);
  clang ??= (async () => {
    const { runClang } = (await import(/* @vite-ignore */ clangUrl)) as { runClang: RunClang };
    const fetchProgress = ({ totalLength, doneLength }: Progress) => {
      for (const l of listeners) l({ done: doneLength, total: totalLength });
    };
    await runClang(null, {}, { fetchProgress });
    return runClang;
  })();
  clang.catch(() => (clang = undefined));
  return clang.finally(() => onProgress && listeners.delete(onProgress));
}

export type Compiled = { module: WebAssembly.Module; error: null } | { module: null; error: string };

const compiled = new Map<string, Promise<Compiled>>();

/** Compiles the learner's code with the harness; the last few results are kept by source. */
export function compileCpp(code: string, spec: Spec, onProgress?: (p: BuildProgress) => void): Promise<Compiled> {
  const key = `${JSON.stringify(spec)}\n${code}`;
  let hit = compiled.get(key);
  if (hit) return hit;
  hit = (async (): Promise<Compiled> => {
    const run = await loadClang(onProgress);
    const stderr: number[] = [];
    const sink = (bytes: Uint8Array | null) => {
      if (bytes) for (const b of bytes) stderr.push(b);
    };
    let out: CppFiles;
    try {
      out = await run(["clang++", ...CPP_FLAGS, "harness.cc", "-o", "solution.wasm"], cppFiles(code, spec), {
        stdout: sink,
        stderr: sink,
        decodeASCII: false,
      });
    } catch (e) {
      if (e instanceof Error && "code" in e) return { module: null, error: compileError(new TextDecoder().decode(new Uint8Array(stderr))) };
      throw e;
    }
    const wasm = out["solution.wasm"];
    if (!(wasm instanceof Uint8Array)) return { module: null, error: compileError(new TextDecoder().decode(new Uint8Array(stderr))) };
    return { module: await WebAssembly.compile(wasm as Uint8Array<ArrayBuffer>), error: null };
  })();
  hit.catch(() => compiled.delete(key));
  compiled.set(key, hit);
  while (compiled.size > 4) compiled.delete(compiled.keys().next().value!);
  return hit;
}

class Exit extends Error {
  constructor(readonly code: number) {
    super(`exit(${code})`);
  }
}

const ENOSYS = 52;
const EBADF = 8;

/** Just enough of WASI for a reactor that prints and reads the clock. */
function wasi(mem: () => WebAssembly.Memory, write: (fd: number, bytes: Uint8Array) => void): WebAssembly.ModuleImports {
  const view = () => new DataView(mem().buffer);
  const impl: Record<string, (...a: number[]) => number> = {
    fd_write(fd, iovs, len, nwritten) {
      const v = view();
      let n = 0;
      for (let i = 0; i < len; i++) {
        const ptr = v.getUint32(iovs + i * 8, true);
        const size = v.getUint32(iovs + i * 8 + 4, true);
        write(fd, new Uint8Array(mem().buffer, ptr, size).slice());
        n += size;
      }
      view().setUint32(nwritten, n, true);
      return 0;
    },
    fd_close: () => 0,
    fd_seek: () => ENOSYS,
    fd_read: () => EBADF,
    fd_fdstat_get(fd, at) {
      if (fd > 2) return EBADF;
      const v = view();
      v.setUint8(at, 2);
      v.setUint16(at + 2, 0, true);
      v.setBigUint64(at + 8, 0n, true);
      v.setBigUint64(at + 16, 0n, true);
      return 0;
    },
    fd_prestat_get: () => EBADF,
    fd_prestat_dir_name: () => EBADF,
    environ_sizes_get(count, size) {
      view().setUint32(count, 0, true);
      view().setUint32(size, 0, true);
      return 0;
    },
    environ_get: () => 0,
    args_sizes_get(count, size) {
      view().setUint32(count, 0, true);
      view().setUint32(size, 0, true);
      return 0;
    },
    args_get: () => 0,
    clock_time_get(_id, _precision, at) {
      view().setBigUint64(at, BigInt(Math.round(performance.now() * 1e6)), true);
      return 0;
    },
    clock_res_get(_id, at) {
      view().setBigUint64(at, 1000n, true);
      return 0;
    },
    random_get(ptr, len) {
      crypto.getRandomValues(new Uint8Array(mem().buffer, ptr, len));
      return 0;
    },
    sched_yield: () => 0,
    proc_exit(code) {
      throw new Exit(code);
    },
  };
  return new Proxy(impl, { get: (t, k: string) => t[k] ?? (() => ENOSYS) });
}

const TRAPS: [RegExp, string][] = [
  [/unreachable/i, "your code crashed, often from abort() or an assert"],
  [/out of bounds|null function|misaligned/i, "your code read or wrote memory it doesn't own, often through a null pointer or an index past the end"],
  [/divide by zero|division by zero/i, "division by zero"],
  [/remainder by zero/i, "modulo by zero"],
  [/integer overflow/i, "integer overflow in a division"],
];

/** A trap as the learner should read it: the sanitizer's or libc++'s reason when one was given, then assert()'s. */
function trapMessage(e: unknown, printed: string, ub: string): { name: string; message: string } {
  if (ub) return { name: "RuntimeError", message: ub };
  if (e instanceof Exit) return { name: "SystemExit", message: `your code called exit(${e.code})` };
  if (e instanceof RangeError && /call stack/i.test(e.message)) return { name: "RecursionError", message: "maximum recursion depth exceeded" };
  const msg = e instanceof Error ? e.message : String(e);
  const said = /^Assertion failed: (.*)$/m.exec(printed);
  if (said) return { name: "AssertionError", message: said[1]!.trim() };
  for (const [re, text] of TRAPS) if (re.test(msg)) return { name: "RuntimeError", message: text };
  return { name: "RuntimeError", message: msg };
}

type Kind = "call" | "new" | "method";
const KIND: Record<Kind, number> = { call: 0, new: 1, method: 2 };

interface Exports {
  memory: WebAssembly.Memory;
  _initialize?: () => void;
  myleet_alloc(n: number): number;
  myleet_invoke(kind: number, handle: number, buf: number, len: number): number;
  myleet_reply_len(): number;
  myleet_used_ms(): number;
  myleet_ub(): number;
  myleet_keep(key: number, buf: number, len: number): void;
  myleet_forget(key: number): void;
}

class KeptKey {
  constructor(readonly key: number) {}
}

/** A fresh instance per run, so one run's globals and handles never leak into the next. */
export function loadCpp(module: WebAssembly.Module): Target {
  let printed: number[] = [];
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  let ex: Exports;
  const start = () => {
    const env = { myleet_now: () => performance.now() };
    const inst = new WebAssembly.Instance(module, {
      env,
      wasi_snapshot_preview1: wasi(
        () => ex.memory,
        (_fd, bytes) => {
          for (const b of bytes) printed.push(b);
        },
      ),
    });
    ex = inst.exports as unknown as Exports;
    ex._initialize?.();
  };
  start();

  let used = 0;
  let budget: number | null = null;
  const MARK = Object.freeze({});

  // The kept lists' JSON (see bridge.py), and which of them the current instance has.
  const keptJson = new Map<number, string>();
  let loaded = new Set<number>();

  function load(payload: string, keep: string | null | undefined): number[] {
    const k = keep ? (JSON.parse(keep) as { c?: Record<string, string>; x?: number[] }) : {};
    for (const [key, json] of Object.entries(k.c ?? {})) {
      keptJson.set(Number(key), json);
      loaded.delete(Number(key));
    }
    for (const m of payload.matchAll(/\{"#":\s*(\d+)[,}]/g)) {
      const key = Number(m[1]);
      const json = keptJson.get(key);
      if (loaded.has(key) || json === undefined) continue;
      const body = enc.encode(json);
      const buf = ex.myleet_alloc(body.length);
      new Uint8Array(ex.memory.buffer, buf, body.length).set(body);
      ex.myleet_keep(key, buf, body.length);
      loaded.add(key);
    }
    return k.x ?? [];
  }

  function invoke(kind: Kind, name: string, handle: number, payload: string, keep?: string | null): string {
    const drops = load(payload, keep);
    try {
      return call(kind, name, handle, payload);
    } finally {
      for (const key of drops) {
        keptJson.delete(key);
        if (loaded.delete(key)) ex.myleet_forget(key);
      }
    }
  }

  function call(kind: Kind, name: string, handle: number, payload: string): string {
    printed = [];
    const body = enc.encode(`${name}\0${payload}`);
    let raw: string;
    try {
      const buf = ex.myleet_alloc(body.length);
      new Uint8Array(ex.memory.buffer, buf, body.length).set(body);
      const at = ex.myleet_invoke(KIND[kind], handle, buf, body.length);
      raw = dec.decode(new Uint8Array(ex.memory.buffer, at, ex.myleet_reply_len()));
      used += ex.myleet_used_ms();
    } catch (e) {
      const said = dec.decode(new Uint8Array(printed));
      const err = trapMessage(e, said, cString(ex.memory, ex.myleet_ub()));
      // A trap can leave memory half-written; later calls get a clean instance.
      start();
      loaded = new Set();
      return JSON.stringify({ error: err, out: said });
    }
    const out = JSON.stringify(dec.decode(new Uint8Array(printed)));
    if (budget !== null && used > budget) return JSON.stringify({ slow: Math.round(used), budget: Math.round(budget) });
    return `{"out":${out},${raw.slice(1)}`;
  }

  const target: Target = {
    last: "",
    keepsTrees: true,
    startTest(name, budgetMs) {
      used = 0;
      budget = name.startsWith("test_large_") ? (budgetMs ?? null) : null;
    },
    ref(key) {
      return keptJson.has(key) ? new KeptKey(key) : null;
    },
    fast(kind, name, handle, ...args) {
      const payload = `{"n":[],"v":[${args.map((x) => (x instanceof KeptKey ? `{"#":${x.key}}` : prim(x))).join(",")}]}`;
      const reply = invoke(kind, name, handle, payload);
      const r = JSON.parse(reply) as { out?: string; n?: unknown[]; v?: { r?: unknown; h?: unknown; a?: unknown[] } };
      const v = r.v?.[kind === "new" ? "h" : "r"];
      // Primitive arguments and unchanged kept lists need nothing copied back.
      const same = !r.v?.a || r.v.a.every((x) => x === null || typeof x !== "object");
      const simple = !r.out && r.v && !r.n?.length && same && (v === null || typeof v !== "object") && (typeof v !== "number" || Number.isSafeInteger(v) || !Number.isInteger(v));
      if (simple) return v ?? undefined;
      target.last = reply;
      return MARK;
    },
    invoke,
  };
  return target;
}

function cString(memory: WebAssembly.Memory, at: number): string {
  const bytes = new Uint8Array(memory.buffer, at);
  return new TextDecoder().decode(bytes.subarray(0, bytes.indexOf(0)));
}

function prim(x: unknown): string {
  if (x === undefined || x === null) return "null";
  if (typeof x === "bigint") return x.toString();
  if (typeof x === "number" && !Number.isFinite(x)) return Number.isNaN(x) ? "NaN" : x > 0 ? "Infinity" : "-Infinity";
  return JSON.stringify(x);
}
