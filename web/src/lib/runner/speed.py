"""Times a passing solution on inputs of growing size.

A problem opts in from its `test_problem.py` with two names the tests never collect:

    SPEED = {"expected": "O(n)", "growth": 1, "max_n": 100_000}

    def speed_case(n):
        nums = list(range(n))
        return lambda: two_sum(nums, 2 * n - 3)

`speed_case(n)` builds a fresh input of size `n` and returns a call that runs the learner's
code on it; only the call is timed. `growth` is how fast the expected answer's time grows
with `n` as a power (0 for O(log n), 1 for O(n) and O(n log n), 2 for O(n^2)), and
`expected` is how a learner reads it. The sizes double from `START` up to `max_n`, and the
engine stops early once a call gets slow, so `max_n` can sit above the problem's tests. Set
it high enough that a quadratic answer built on fast list shifts (`pop(i)`, `del nums[i]`)
passes 8 ms there; at 10_000 those calls still take about 1 ms and read as linear.
The engine only measures; the verdict is decided in TypeScript (`speed.ts`).
"""

import gc
import time
from collections.abc import Callable
from types import ModuleType

START = 32
# Stop climbing once one call takes this long: a slow answer has shown its curve by then.
SLOW_CALL = 0.25
# Never start a size whose predicted call is longer than this.
MAX_PREDICTED = 0.6
# The whole check, building inputs included.
BUDGET = 3.0
# Calls shorter than this are batched until the batch is this long, so the timer's
# resolution in the browser (as coarse as 0.1 ms) stays well under one sample.
MIN_BATCH = 0.006
# Values held across a batch at once, so a fast call on a big input never batches big copies.
BATCH_VALUES = 400_000
ROUNDS = 3


def _time_batch(case: Callable[[int], Callable[[], object]], n: int, reps: int) -> float:
    calls = [case(n) for _ in range(reps)]
    enabled = gc.isenabled()
    gc.disable()
    try:
        t = time.perf_counter()
        for c in calls:
            c()
        return (time.perf_counter() - t) / reps
    finally:
        if enabled:
            gc.enable()


def _measure(case: Callable[[int], Callable[[], object]], n: int, deadline: float) -> float:
    """The fastest of a few samples of one call at size `n`, in seconds."""
    reps = 1
    best = float("inf")
    for _ in range(ROUNDS):
        dt = _time_batch(case, n, reps)
        best = min(best, dt)
        if dt > SLOW_CALL / 2 or time.perf_counter() > deadline:
            break
        if dt * reps < MIN_BATCH:
            cap = max(1, BATCH_VALUES // max(n, 1))
            reps = min(cap, max(reps, int(MIN_BATCH / max(dt, 1e-6)) + 1))
    return best


def check(module: ModuleType) -> dict[str, object] | None:
    """`{"spec": SPEED, "points": [[n, seconds], ...], "error": str | None}`, or None when
    the problem has no speed check."""
    spec = getattr(module, "SPEED", None)
    case = getattr(module, "speed_case", None)
    if not isinstance(spec, dict) or not callable(case):
        return None
    max_n = int(spec.get("max_n", 0))
    start = time.perf_counter()
    deadline = start + BUDGET
    points: list[list[float]] = []
    error: str | None = None
    n = min(START, max_n)
    while n <= max_n:
        if len(points) >= 2:
            (_, t1), (_, t2) = points[-2], points[-1]
            ratio = t2 / t1 if t1 > 0 else 2.0
            if t2 * max(ratio, 2.0) * 1.5 > MAX_PREDICTED:
                break
        try:
            t = _measure(case, n, deadline)
        except Exception as e:
            error = f"{type(e).__name__}: {e}"[:200]
            break
        points.append([n, t])
        if t > SLOW_CALL or time.perf_counter() > deadline:
            break
        if n == max_n:
            break
        n = min(n * 2, max_n)
    return {"spec": spec, "points": points, "error": error}
