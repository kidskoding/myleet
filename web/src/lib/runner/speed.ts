// The speed check's verdict: whether a passing answer's time grows faster than the problem
// expects, from the timings `speed.py` took on inputs of doubling size. Pure, so it is tested.

/** A problem's `SPEED` from its `test_problem.py`. */
export interface SpeedSpec {
  /** How a learner reads the expected time: "O(n)". */
  expected: string;
  /** How fast the expected answer's time grows with the generator's n, as a power. */
  growth: number;
  max_n: number;
}

/** The `SPEED` line of a problem's tests, read without running them, or null when it has none. */
export function speedSpec(test: string): Pick<SpeedSpec, "expected" | "growth"> | null {
  const m = /^SPEED = \{"expected":\s*"([^"]+)",\s*"growth":\s*([\d.]+)/m.exec(test);
  return m ? { expected: m[1]!, growth: Number(m[2]) } : null;
}

export interface SpeedRaw {
  spec: SpeedSpec;
  /** `[n, seconds]` per size, smallest first. */
  points: [number, number][];
  error: string | null;
}

export interface SpeedVerdict {
  slow: boolean;
  expected: string;
  /** The learner's growth named like "O(n²)", or null when it falls between the names. */
  measured: string | null;
  /** The fitted power; null when too few timings were long enough to fit. */
  slope: number | null;
}

/** Timings below this are mostly timer noise, so the fit leaves them out. */
const MIN_FIT_S = 0.0015;
/** A slow verdict needs a call at least this long: a curve that never costs anything is fine. */
const MIN_SLOW_S = 0.008;
/** How much faster than expected the time must grow. Wide, so O(n log n) never reads as O(n²). */
const MARGIN = 0.7;
const FIT_POINTS = 4;
const STEEP_MIN_S = 0.02;
const STEEP_MARGIN = 1.5;

/** Least-squares slope of log(t) against log(n). */
function fit(points: [number, number][]): number {
  const xs = points.map(([n]) => Math.log(n));
  const ys = points.map(([, t]) => Math.log(t));
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = ys.reduce((a, b) => a + b, 0) / ys.length;
  let num = 0;
  let den = 0;
  for (let i = 0; i < xs.length; i++) {
    num += (xs[i]! - mx) * (ys[i]! - my);
    den += (xs[i]! - mx) ** 2;
  }
  return den ? num / den : 0;
}

const SUPER = ["", "", "²", "³"];

/** "O(n²)" for a fitted power near a whole number, when the expected time is in plain n. */
function nameOf(slope: number, expected: string): string | null {
  if (/[a-mo-z]/i.test(expected.replace(/\blog\b/g, "").replace(/^O/, ""))) return null;
  const k = Math.round(slope);
  if (k < 1 || k >= SUPER.length || Math.abs(slope - k) > 0.35) return null;
  return `O(n${SUPER[k]})`;
}

export function speedVerdict(raw: SpeedRaw): SpeedVerdict {
  const { expected, growth } = raw.spec;
  const usable = raw.points.filter(([, t]) => t >= MIN_FIT_S).slice(-FIT_POINTS);
  const longest = Math.max(0, ...raw.points.map(([, t]) => t));
  // An answer so slow that the climb stopped after two long calls still shows its curve, so two
  // points count when the jump between them is far past the margin.
  const two = usable.length === 2 && longest >= STEEP_MIN_S;
  if (usable.length < 3 && !two) return { slow: false, expected, measured: null, slope: null };
  const slope = fit(usable);
  const slow = slope >= growth + (two ? STEEP_MARGIN : MARGIN) && longest >= MIN_SLOW_S;
  return { slow, expected, measured: slow ? nameOf(slope, expected) : null, slope };
}
