import { describe, expect, it } from "vitest";
import { speedSpec, speedVerdict, type SpeedRaw } from "./speed";

/** Timings for `t = c · n^power`, doubling n from 32 the way `speed.py` does. */
function curve(power: number, c: number, sizes = 8, expected = "O(n)", growth = 1): SpeedRaw {
  const points: [number, number][] = [];
  for (let i = 0, n = 32; i < sizes; i++, n *= 2) points.push([n, c * n ** power]);
  return { spec: { expected, growth, max_n: 32 * 2 ** (sizes - 1) }, points, error: null };
}

describe("speedVerdict", () => {
  it("passes an answer that grows as expected", () => {
    const v = speedVerdict(curve(1, 1e-5));
    expect(v.slow).toBe(false);
    expect(v.slope).toBeCloseTo(1, 5);
  });

  it("names a quadratic answer to a linear problem", () => {
    expect(speedVerdict(curve(2, 1e-7, 6))).toMatchObject({ slow: true, expected: "O(n)", measured: "O(n²)" });
  });

  it("never calls O(n log n) slow against O(n)", () => {
    const points = curve(1, 1e-5).points.map(([n, t]): [number, number] => [n, t * Math.log2(n)]);
    expect(speedVerdict({ ...curve(1, 1e-5), points })).toMatchObject({ slow: false, measured: null });
  });

  it("says nothing when the calls are too fast to fit", () => {
    expect(speedVerdict(curve(2, 1e-12))).toMatchObject({ slow: false, slope: null });
  });

  it("needs a call long enough to matter before it says slow", () => {
    const tiny: SpeedRaw = { ...curve(2, 1e-9), points: [[32, 0.0016], [64, 0.0032], [128, 0.0064]] };
    expect(speedVerdict(tiny).slow).toBe(false);
  });

  it("reads a steep climb that stopped after two long calls", () => {
    const raw: SpeedRaw = { spec: { expected: "O(n)", growth: 1, max_n: 4096 }, points: [[32, 0.0004], [64, 0.012], [128, 0.19]], error: null };
    expect(speedVerdict(raw)).toMatchObject({ slow: true, measured: null });
  });

  it("leaves the growth unnamed when the expected time has other letters", () => {
    expect(speedVerdict(curve(2, 1e-7, 6, "O(n + m)")).measured).toBeNull();
    expect(speedVerdict(curve(2, 1e-7, 6, "O(1) per query")).measured).toBeNull();
  });

  it("measures against the problem's own growth", () => {
    expect(speedVerdict(curve(2, 1e-7, 6, "O(n²)", 2)).slow).toBe(false);
    expect(speedVerdict(curve(3, 1e-9, 6, "O(n²)", 2))).toMatchObject({ slow: true, measured: "O(n³)" });
  });
});

describe("speedSpec", () => {
  it("reads the expected time and growth from the tests", () => {
    expect(speedSpec('from solution import f\n\nSPEED = {"expected": "O(n log n)", "growth": 1, "max_n": 50_000}\n')).toEqual({ expected: "O(n log n)", growth: 1 });
    expect(speedSpec("def test_a():\n    pass\n")).toBeNull();
  });
});
