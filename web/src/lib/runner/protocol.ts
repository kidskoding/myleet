import type { SpeedRaw } from "./speed";
import type { BuildProgress, Completion, LoadStage, Position, RunInput, RunResult, Signature, Trace, TraceInput } from "./types";

export type Request =
  | { id: number; type: "init"; indexURL: string; lib: Record<string, string> }
  | { id: number; type: "run"; input: RunInput }
  | { id: number; type: "speed"; input: RunInput }
  | { id: number; type: "build"; input: RunInput }
  | { id: number; type: "trace"; input: TraceInput }
  | { id: number; type: "complete"; pos: Position }
  | { id: number; type: "hover"; pos: Position }
  | { id: number; type: "signatures"; pos: Position };

export interface Replies {
  init: null;
  run: RunResult;
  speed: SpeedRaw;
  build: null;
  trace: Trace;
  complete: Completion[];
  hover: string;
  signatures: Signature[];
}

export type Response =
  | { id: number; ok: true; value: unknown }
  | { id: number; ok: false; error: string }
  | { id: number; running: string }
  | { id: number; building: BuildProgress }
  | { id: -1; progress: LoadStage };
