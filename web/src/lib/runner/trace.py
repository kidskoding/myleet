"""Records a run of Python code one line at a time, for the step-through viewer.

`trace_block` runs a note's code block: the blocks before it in the same note run first,
untraced, since later blocks use the classes and inputs earlier ones defined. `trace_call`
records only the given files while a callable runs, such as one test of a problem calling
the learner's solution.

Each step holds the line, the call stack with every frame's variables, and the objects
those variables reach. Objects are encoded once and interned in a table, so a step names
each object by a small id and a table index: two steps that share an index for an id saw
the same contents, which is how the viewer knows what changed. A frame's variables are
interned in the same table, and so is each frame, so a deep call stack isn't repeated in
full on every step.

Nothing the tracer does may raise into the traced program: values whose `repr`, `str`,
ordering or attributes raise are shown as `…` instead.
"""

import __future__

import collections
import contextlib
import io
import json
import math
import sys
import types

BLOCK = "<step>"
MAX_STEPS = 1000
MAX_ITEMS = 64
MAX_OBJECTS = 300
MAX_TEXT = 80
CO_NEWLOCALS = 0x02
CO_GENERATOR = 0x20
SKIP_LINE = ("def ", "async def ", "class ", "@", "import ", "from ")
# `from __future__ import annotations` binds a _Feature, which is setup, not program state.
HIDDEN = (types.FunctionType, types.BuiltinFunctionType, types.MethodType, types.ModuleType, type, __future__._Feature)


class TooManySteps(BaseException):
    """Stops a run once it has recorded enough steps. A BaseException, so the traced
    code's own `except Exception` can't swallow it."""


class Recorder:
    def __init__(self, files, source_lines, max_steps):
        self.files = files
        self.lines = source_lines
        self.max_steps = max_steps
        self.steps = []
        self.table = []
        self.interned = {}
        self.ids = {}
        self.alive = []
        self.out = io.StringIO()
        self.frame_ids = {}
        self.error = None
        self.truncated = False
        self.raised = []
        # Frames an exception is passing through: (frame id) -> exception type name.
        self.unwinding = {}
        self.module_names: set[str] = set()

    # Values -----------------------------------------------------------------

    def ref(self, obj):
        key = id(obj)
        n = self.ids.get(key)
        if n is None:
            n = len(self.ids) + 1
            self.ids[key] = n
            # Keep it alive so its id is never reused by a new object.
            self.alive.append(obj)
        return n

    def value(self, v, todo):
        if v is None or isinstance(v, bool):
            return v
        if isinstance(v, int):
            return v if abs(v) < 2**53 else ["s", _short(_int_text(v)), "int"]
        if isinstance(v, float):
            if math.isfinite(v):
                return v
            return ["s", "inf" if v > 0 else ("-inf" if v < 0 else "nan"), "float"]
        if isinstance(v, str):
            return ["s", v if len(v) <= MAX_TEXT else v[: MAX_TEXT - 1] + "…"]
        if isinstance(v, HIDDEN):
            return ["s", str(getattr(v, "__name__", None) or type(v).__name__), "fn"]
        todo.append(v)
        return ["r", self.ref(v)]

    def encode(self, obj, todo):
        mark = len(todo)
        try:
            return self._encode(obj, todo)
        except Exception:
            # The object's own methods raised: show it without its contents.
            del todo[mark:]
            return {"t": "repr", "c": type(obj).__name__, "v": "…"}

    def _encode(self, obj, todo):
        cls = type(obj).__name__
        if isinstance(obj, (list, tuple, collections.deque)):
            kind = "deque" if isinstance(obj, collections.deque) else ("tuple" if isinstance(obj, tuple) else "list")
            items = list(obj)[:MAX_ITEMS] if isinstance(obj, collections.deque) else obj[:MAX_ITEMS]
            return {"t": "seq", "c": kind, "n": len(obj), "v": [self.value(x, todo) for x in items]}
        if isinstance(obj, (set, frozenset)):
            items = list(obj)
            with contextlib.suppress(Exception):
                items.sort()
            return {"t": "set", "c": cls, "n": len(obj), "v": [self.value(x, todo) for x in items[:MAX_ITEMS]]}
        if isinstance(obj, dict):
            pairs = list(obj.items())[:MAX_ITEMS]
            return {"t": "map", "c": cls, "n": len(obj), "v": [[self.value(k, todo), self.value(v, todo)] for k, v in pairs]}
        fields = None
        if hasattr(obj, "__dict__") and isinstance(getattr(obj, "__dict__", None), dict):
            fields = list(vars(obj).items())
        elif hasattr(type(obj), "__slots__"):
            fields = [(s, getattr(obj, s)) for s in _slots(type(obj)) if hasattr(obj, s)]
        if fields is not None:
            return {
                "t": "obj",
                "c": cls,
                "v": [[k, self.value(v, todo)] for k, v in fields[:MAX_ITEMS] if not k.startswith("__")],
            }
        return {"t": "repr", "c": cls, "v": _short(repr(obj))}

    def intern(self, enc):
        s = json.dumps(enc, separators=(",", ":"))
        i = self.interned.get(s)
        if i is None:
            i = len(self.table)
            self.table.append(enc)
            self.interned[s] = i
        return i

    # Frames -----------------------------------------------------------------

    def visible(self, frame):
        code = frame.f_code
        if code.co_filename not in self.files:
            return False
        # A class body runs like a function but has no locals of its own.
        return code.co_name == "<module>" or bool(code.co_flags & CO_NEWLOCALS)

    def frame_vars(self, frame, todo, module):
        out = []
        names = frame.f_locals
        for k, v in list(names.items()):
            # `.0` is the iterator CPython hands a comprehension or generator expression.
            if k.startswith(("__", ".")) or isinstance(v, HIDDEN):
                continue
            if module and k not in self.module_names:
                continue
            out.append([k, self.value(v, todo)])
        return out

    def frame_id(self, frame):
        # Python reuses a dead frame's address, so keep each frame alive while it
        # has an id: otherwise a new call could inherit an old frame's id.
        known = self.frame_ids.get(id(frame))
        if known is not None and known[1] is frame:
            return known[0]
        n = len(self.frame_ids) + 1
        self.frame_ids[id(frame)] = (n, frame)
        return n

    def snapshot(self, frame, event, arg):
        stack = []
        f = frame
        while f is not None:
            if self.visible(f):
                stack.append(f)
            f = f.f_back
        stack.reverse()
        todo = []
        frames = []
        for f in stack:
            module = f.f_code.co_name == "<module>"
            entry = {
                "id": self.frame_id(f),
                "n": f.f_code.co_name,
                "l": f.f_lineno,
                "v": self.intern(self.frame_vars(f, todo, module)),
            }
            if not module:
                c = f.f_code
                count = c.co_argcount + c.co_kwonlyargcount + bool(c.co_flags & 0x04) + bool(c.co_flags & 0x08)
                entry["p"] = self.intern([n for n in c.co_varnames[:count] if not n.startswith(".")])
            frames.append(self.intern(entry))
        step = {"l": frame.f_lineno, "e": event, "f": frames, "o": self.out.tell()}
        if event in ("return", "yield"):
            step["r"] = self.value(arg, todo)
        elif event == "exception":
            step["x"] = [arg[0].__name__, _short(_safe_str(arg[1]), 200)]
        elif event == "unwind":
            step["x"] = [arg, ""]
        heap = []
        seen = set()
        while todo and len(seen) < MAX_OBJECTS:
            obj = todo.pop(0)
            n = self.ref(obj)
            if n in seen:
                continue
            seen.add(n)
            heap.append([n, self.intern(self.encode(obj, todo))])
        step["h"] = heap
        if len(seen) >= MAX_OBJECTS and todo:
            step["more"] = True
        self.steps.append(step)
        if len(self.steps) >= self.max_steps:
            self.truncated = True
            raise TooManySteps

    # Tracing ----------------------------------------------------------------

    def quiet_line(self, frame):
        if frame.f_code.co_name != "<module>":
            return False
        i = frame.f_lineno - 1
        text = self.lines[i].strip() if 0 <= i < len(self.lines) else ""
        return text.startswith(SKIP_LINE) or not text

    def local(self, frame, event, arg):
        if event == "line":
            # A line after an exception means this frame caught it.
            self.unwinding.pop(id(frame), None)
            if not self.quiet_line(frame):
                self.snapshot(frame, "line", None)
        elif event == "return":
            unwound = self.unwinding.pop(id(frame), None)
            if frame.f_code.co_name == "<module>":
                pass
            elif unwound is not None:
                # The frame ends because an exception passes through it, not with a value.
                self.snapshot(frame, "unwind", unwound)
            elif frame.f_code.co_flags & CO_GENERATOR:
                # A generator's return event fires at each yield.
                self.snapshot(frame, "yield", arg)
            else:
                self.snapshot(frame, "return", arg)
        elif event == "exception":
            exc = arg[1]
            if isinstance(exc, (StopIteration, GeneratorExit, TooManySteps)):
                return self.local
            self.unwinding[id(frame)] = arg[0].__name__
            # Note an exception once, where it started. The exception is kept alive so its
            # id can't be reused by a later one.
            if not any(e is exc for e in self.raised):
                self.raised.append(exc)
                self.snapshot(frame, "exception", arg)
        return self.local

    def tracer(self, frame, event, arg):
        if event == "call" and self.visible(frame):
            if frame.f_code.co_name != "<module>":
                self.snapshot(frame, "call", None)
            return self.local
        return None

    def result(self):
        return json.dumps(
            {
                "steps": self.steps,
                "objects": self.table,
                "output": self.out.getvalue()[:20000],
                "error": self.error,
                "truncated": self.truncated,
            },
            separators=(",", ":"),
        )


def _short(text, limit=MAX_TEXT):
    return text if len(text) <= limit else text[: limit - 1] + "…"


def _safe_str(x):
    try:
        return str(x)
    except Exception:
        return ""


def _int_text(v):
    try:
        return str(v)
    except ValueError:
        # Past Python's digit limit for str(int).
        return f"an int of {v.bit_length()} bits"


def _slots(cls):
    """Every slot name on `cls` and its bases. `__slots__ = "val"` names one slot."""
    out = []
    for c in cls.__mro__:
        s = c.__dict__.get("__slots__", ())
        for name in (s,) if isinstance(s, str) else s:
            if name not in out and name not in ("__dict__", "__weakref__"):
                out.append(name)
    return out


def _module_names(code):
    """Names the block itself assigns at module level, the only globals worth showing."""
    out = set()
    try:
        c = compile(code, BLOCK, "exec")
    except SyntaxError:
        return out
    out.update(c.co_names)
    return out


def _run(rec, fn):
    old = sys.gettrace()
    try:
        with contextlib.redirect_stdout(rec.out), contextlib.redirect_stderr(rec.out):
            sys.settrace(rec.tracer)
            try:
                fn()
            finally:
                sys.settrace(old)
    except TooManySteps:
        pass
    except SyntaxError as e:
        rec.error = {"type": "SyntaxError", "message": str(e.msg), "line": e.lineno or 0}
    except BaseException as e:
        tb = e.__traceback__
        line = 0
        while tb is not None:
            if tb.tb_frame.f_code.co_filename in rec.files:
                line = tb.tb_lineno
            tb = tb.tb_next
        rec.error = {"type": type(e).__name__, "message": str(e)[:300], "line": line}


def trace_block(code, prelude_json, max_steps=MAX_STEPS):
    """Runs the earlier blocks untraced, then records `code`."""
    scope = {"__name__": "__main__", "__builtins__": __builtins__}
    with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
        for block in json.loads(prelude_json):
            with contextlib.suppress(BaseException):
                exec(compile(block, "<earlier>", "exec"), scope)
    rec = Recorder({BLOCK}, code.split("\n"), int(max_steps))
    rec.module_names = _module_names(code)

    def go():
        exec(compile(code, BLOCK, "exec"), scope)

    _run(rec, go)
    return rec.result()


def trace_call(solution_path, code, call, max_steps=MAX_STEPS):
    """Records the learner's solution (staged at `solution_path`) while `call()` runs."""
    rec = Recorder({solution_path}, code.split("\n"), int(max_steps))
    rec.module_names = set()
    _run(rec, call)
    return rec.result()
