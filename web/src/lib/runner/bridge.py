"""Lets the Python tests grade a solution written in another language.

The engine stages a `solution.py` that calls `namespace()`. It runs the Python starter for
its node classes and its signatures, then stands a forwarder in for each function and
design class. A forwarder sends its arguments to the target (the learner's code in the
worker, as `globalThis._myleetTarget`) as JSON and turns the answer back into Python.

Nodes cross as a flat table, so deep lists and cycles never recurse. Each node the tests
built keeps its index (`o`), so an answer that returns or rewires one of them hands back
that same object, and a list argument changed in place is copied back into the caller's.
"""

import inspect
import json
from typing import Any

TOO_SLOW = "MyleetTooSlow"


class _State:
    spec: dict[str, Any] | None = None
    starter = ""
    budget_ms: float | None = None
    error: str | None = None
    target: Any = None


_state = _State()


class MyleetTooSlow(Exception):
    pass


def configure(starter, spec_json, budget_ms, error):
    # JS null arrives as pyodide's jsnull, not None.
    budget_ms = budget_ms if isinstance(budget_ms, (int, float)) else None
    error = error if isinstance(error, str) else None
    _state.starter = starter
    _state.spec = json.loads(spec_json)
    _state.budget_ms = budget_ms
    _state.error = error
    _state.target = None


def start_test(name):
    if _state.spec is not None and _state.error is None:
        _target().startTest(name, _state.budget_ms)


def _target():
    t = _state.target
    if t is None:
        import js  # ty: ignore[unresolved-import]

        t = _state.target = js._myleetTarget
    return t


_PRIM = (int, float, str, bool, type(None))


def _encode(values):
    """`values` as JSON with a flat node table, and the node objects by index."""
    objs = []
    ids = {}

    def val(x):
        t = type(x)
        if t in _PRIM:
            return x
        if t is list or t is tuple:
            if all(type(e) in _PRIM for e in x):
                return x
            return [val(e) for e in x]
        k = ids.get(id(x))
        if k is None:
            k = len(objs)
            ids[id(x)] = k
            objs.append(x)
        return {"@": k}

    if all(type(v) in _PRIM for v in values):
        return '{"n":[],"v":' + json.dumps(values) + "}", objs
    out = [val(v) for v in values]
    nodes = []
    i = 0
    while i < len(objs):
        o = objs[i]
        nodes.append({"t": type(o).__name__, "f": {name: val(v) for name, v in vars(o).items()}})
        i += 1
    return json.dumps({"n": nodes, "v": out}), objs


def _decode(payload, objs, classes, fallback):
    table = payload["n"]
    if not table and type(payload["v"].get("r")) in _PRIM and "a" not in payload["v"]:
        return payload["v"]
    made = []
    for e in table:
        if "o" in e:
            made.append(objs[e["o"]])
            continue
        cls = classes.get(e.get("t")) or fallback
        if cls is None:
            raise TypeError("the answer returned an object, but this problem has no node class")
        made.append(cls.__new__(cls))

    def val(x):
        if type(x) is list:
            return [val(e) for e in x]
        if type(x) is dict:
            if "@" in x:
                return made[x["@"]]
            if "big" in x:
                return int(x["big"])
            raise TypeError("the answer returned a value the tests can't read")
        return x

    for e, obj in zip(table, made):
        for name, v in e["f"].items():
            setattr(obj, name, val(v))
    return {key: val(v) for key, v in payload["v"].items()}


def _write_back(orig, new):
    if not isinstance(orig, list) or not isinstance(new, list):
        return
    for i in range(min(len(orig), len(new))):
        if isinstance(orig[i], list) and isinstance(new[i], list):
            _write_back(orig[i], new[i])
        else:
            orig[i] = new[i]
    del orig[len(new) :]
    orig.extend(new[len(orig) :])


def _coerce(x, ty):
    k = ty["k"]
    if k == "opt":
        return None if x is None else _coerce(x, ty["of"])
    if k == "bool" and type(x) is int:
        return bool(x)
    if k == "float" and type(x) is int:
        return float(x)
    if k == "int" and type(x) is float and x.is_integer():
        return int(x)
    if k == "list" and type(x) is list:
        return [_coerce(e, ty["of"]) for e in x]
    return x


def _node_name(ty):
    while ty["k"] in ("opt", "list"):
        ty = ty["of"]
    return ty.get("name") if ty["k"] == "node" else None


_ERRORS = {}


def _error(name, message):
    if name == "NotImplementedError":
        return NotImplementedError(message)
    cls = _ERRORS.get(name)
    if cls is None:
        # builtins keeps pytest from printing it as _myleet_bridge.TypeError.
        cls = _ERRORS[name] = type(name, (Exception,), {"__module__": "builtins"})
    return cls(message)


def _invoke(kind, name, handle, args, ret, classes):
    __tracebackhide__ = True
    target = _target()
    objs = ()
    if all(type(a) in _PRIM for a in args):
        r = target.fast(kind, name, handle, *args)
        if type(r) in _PRIM:
            return r if kind == "new" or not ret else _coerce(r, ret)
        raw = json.loads(str(target.last))
    else:
        payload, objs = _encode(args)
        raw = json.loads(str(target.invoke(kind, name, handle, payload)))
    if raw.get("out"):
        print(raw["out"], end="")
    if "error" in raw:
        raise _error(raw["error"]["name"], raw["error"]["message"])
    if "slow" in raw:
        raise MyleetTooSlow(f"{TOO_SLOW}: {raw['slow']} ms over a {raw['budget']} ms budget")
    fallback = classes.get(_node_name(ret)) if ret else None
    if fallback is None:
        nodes = [c for c in classes.values()]
        fallback = nodes[0] if len(nodes) == 1 else None
    back = _decode(raw, objs, classes, fallback)
    for a, b in zip(args, back.get("a", ())):
        _write_back(a, b)
    return back.get("h") if kind == "new" else _coerce(back["r"], ret) if ret else back["r"]


_arity = {}


def _bind(stub, args, kwargs, method=False):
    n = _arity.get(stub)
    if n is None:
        n = _arity[stub] = len(inspect.signature(stub).parameters)
    if not kwargs and len(args) == n:
        return list(args[1:]) if method else list(args)
    bound = inspect.signature(stub).bind(*args, **kwargs)
    bound.apply_defaults()
    return list(bound.args[1:] if method else bound.args)


def namespace():
    __tracebackhide__ = True
    if _state.error:
        name, _, message = _state.error.partition(": ")
        raise _error(name, message) if message and name.isidentifier() else _error("SyntaxError", _state.error)
    spec = _state.spec
    if spec is None:
        raise _error("RuntimeError", "no solution was loaded")
    ns: dict[str, Any] = {"__name__": "_myleet_starter"}
    exec(compile(_state.starter, "starter.py", "exec"), ns)
    node_names = {n["name"] for n in spec["nodes"]}
    classes = {n: ns[n] for n in node_names if n in ns}
    out = {k: v for k, v in ns.items() if not k.startswith("__")}

    for fn in spec["functions"]:
        out[fn["name"]] = _function(fn, ns[fn["name"]], classes)
    for d in spec["designs"]:
        out[d["name"]] = _design(d, ns[d["name"]], classes)
    return out


def _function(fn, stub, classes):
    def call(*args, **kwargs):
        __tracebackhide__ = True
        return _invoke("call", fn["name"], -1, _bind(stub, args, kwargs), fn["ret"], classes)

    call.__name__ = call.__qualname__ = fn["name"]
    setattr(call, "__signature__", inspect.signature(stub))
    return call


def _design(d, stub, classes):
    def init(self, *args, **kwargs):
        __tracebackhide__ = True
        self._myleet_handle = _invoke("new", d["name"], -1, _bind(stub.__init__, (self, *args), kwargs, True), None, classes)

    attrs = {"__init__": init}
    for m in d["methods"]:
        attrs[m["name"]] = _method(m, getattr(stub, m["name"]), classes)
    return type(d["name"], (), attrs)


def _method(m, stub, classes):
    def call(self, *args, **kwargs):
        __tracebackhide__ = True
        args = _bind(stub, (self, *args), kwargs, True)
        return _invoke("method", m["name"], self._myleet_handle, args, m["ret"], classes)

    call.__name__ = call.__qualname__ = m["name"]
    return call
