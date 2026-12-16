"""Lets the Python tests grade a solution written in another language.

The engine stages a `solution.py` that calls `namespace()`. It runs the Python starter for
its node classes and its signatures, then stands a forwarder in for each function and
design class. A forwarder sends its arguments to the target (the learner's code in the
worker, as `globalThis._myleetTarget`) as JSON and turns the answer back into Python.

Nodes cross as a flat table, so deep lists and cycles never recurse. Each node the tests
built keeps its index (`o`), so an answer that returns or rewires one of them hands back
that same object, and a list argument changed in place is copied back into the caller's.

A large argument made only of lists and primitives crosses once. The target keeps it under a
key, and while the tests pass the same unchanged list again, only the key goes. Tests that
search one big grid thousands of times would otherwise spend their time copying the grid.
A large tree or linked list crosses once the same way, and any of its nodes then goes as the
key and the node's index. Setting a field on one of its nodes makes it cross again.
"""

import inspect
import json
from typing import Any

TOO_SLOW = "MyleetTooSlow"
# Below this many values, sending a list again costs less than keeping a copy to compare.
KEEP_MIN = 256
KEEP_MAX = 8


class _State:
    spec: dict[str, Any] | None = None
    starter = ""
    budget_ms: float | None = None
    error: str | None = None
    target: Any = None
    # id -> [list, snapshot, key, ref] for each argument the target keeps. `ref` is the
    # target's handle for it, which `fast` takes in place of the list.
    kept: dict[int, list] = {}
    next_key = 0
    # Keys the target can forget, sent with the next payload.
    drops: list[int] = []
    # key -> nodes of each kept tree or list, by index; and id(node) -> (key, index).
    graphs: dict[int, list] = {}
    member: dict[int, tuple[int, int]] = {}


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
    _state.kept = {}
    _state.drops = []
    _state.graphs = {}
    _state.member = {}


def start_test(name):
    _forget(list(_state.kept))
    for k in list(_state.graphs):
        _forget_graph(k)
    if _state.spec is not None and _state.error is None:
        _target().startTest(name, _state.budget_ms)


def _forget(ids):
    for i in ids:
        e = _state.kept.pop(i, None)
        if e is not None:
            _state.drops.append(e[2])


def _forget_graph(key):
    nodes = _state.graphs.pop(key, None)
    if nodes is not None:
        for o in nodes:
            _state.member.pop(id(o), None)
        _state.drops.append(key)


def _watched_setattr(self, name, value):
    object.__setattr__(self, name, value)
    m = _state.member.get(id(self))
    if m is not None:
        _forget_graph(m[0])


def _watched_delattr(self, name):
    object.__delattr__(self, name)
    m = _state.member.get(id(self))
    if m is not None:
        _forget_graph(m[0])


def _graph(x):
    """The nodes reachable from `x`, `x` first, if they hold only primitives and nodes and
    their classes can be watched for changes; else None."""
    nodes = [x]
    seen = {id(x)}
    i = 0
    while i < len(nodes):
        o = nodes[i]
        i += 1
        cls = type(o)
        if cls.__setattr__ not in (object.__setattr__, _watched_setattr) or not hasattr(o, "__dict__"):
            return None
        for v in vars(o).values():
            t = type(v)
            if t in _PRIM:
                continue
            if t in _SEQ or id(v) in _state.member:
                return None
            if id(v) not in seen:
                seen.add(id(v))
                nodes.append(v)
    return nodes


def _keep_graph(x, fresh, used):
    """`{"#": key, "i": 0}` when the target should keep the nodes reachable from `x`, adding
    them to `fresh`; else None."""
    if not getattr(_target(), "keepsTrees", False):
        return None
    nodes = _graph(x)
    if nodes is None or len(nodes) < KEEP_MIN:
        return None
    if len(_state.graphs) >= KEEP_MAX:
        # Only a graph this payload doesn't name can go.
        old = next((k for k in _state.graphs if k not in fresh and k not in used), None)
        if old is None:
            return None
        _forget_graph(old)
    key = _state.next_key
    _state.next_key += 1
    _state.graphs[key] = nodes
    for i, o in enumerate(nodes):
        _state.member[id(o)] = (key, i)
        cls = type(o)
        if cls.__setattr__ is object.__setattr__:
            cls.__setattr__ = _watched_setattr
            cls.__delattr__ = _watched_delattr
    fresh[key] = nodes
    return {"#": key, "i": 0}


def _target():
    t = _state.target
    if t is None:
        import js  # ty: ignore[unresolved-import]

        t = _state.target = js._myleetTarget
    return t


_PRIM = (int, float, str, bool, type(None))
_SEQ = (list, tuple)


def _snapshot(x):
    """A copy of `x` to compare against and how many values it holds, if `x` is lists,
    tuples and primitives only; else None."""
    kinds = set(map(type, x))
    if kinds.issubset(_PRIM):
        return (x[:] if type(x) is list else x), len(x)
    if not kinds.issubset(_PRIM + _SEQ):
        return None
    out = []
    n = 0
    for e in x:
        if type(e) in _SEQ:
            s = _snapshot(e)
            if s is None:
                return None
            out.append(s[0])
            n += s[1]
        else:
            out.append(e)
            n += 1
    return (out if type(x) is list else tuple(out)), n


def _keep(x, fresh, used):
    """`{"#": key}` when the target keeps `x` (adding it to `fresh` if the target needs the
    values), or None to send `x` as is."""
    kept = _state.kept
    e = kept.get(id(x))
    if e is not None and x == e[1]:
        used.add(e[2])
        return {"#": e[2]}
    s = _snapshot(x)
    if s is None or s[1] < KEEP_MIN:
        if e is not None:
            _forget([id(x)])
        return None
    if e is None:
        if len(kept) >= KEEP_MAX:
            # Only a list this payload doesn't name can go.
            old = next((i for i, k in kept.items() if k[2] not in fresh and k[2] not in used), None)
            if old is None:
                return None
            _forget([old])
        e = kept[id(x)] = [x, s[0], _state.next_key, None]
        _state.next_key += 1
    else:
        e[1] = s[0]
    fresh[e[2]] = x
    return {"#": e[2]}


def _encode(values):
    """`values` as JSON with a flat node table, the node objects by index, the lists the
    target should start keeping, and the JSON that tells it what to keep and forget (None
    when nothing changes). Each kept list goes as its own JSON text, so the C++ target can
    pass the numbers on exactly as written."""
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
        m = _state.member.get(id(x))
        if m is not None:
            used.add(m[0])
            return {"#": m[0], "i": m[1]}
        k = ids.get(id(x))
        if k is None:
            k = len(objs)
            ids[id(x)] = k
            objs.append(x)
        return {"@": k}

    fresh = {}
    used = set()
    out = []
    for v in values:
        t = type(v)
        if t in _PRIM or id(v) in _state.member:
            r = None
        else:
            r = _keep(v, fresh, used) if t in _SEQ else _keep_graph(v, fresh, used)
        out.append(val(v) if r is None else r)
    nodes = []
    i = 0
    while i < len(objs):
        o = objs[i]
        nodes.append({"t": type(o).__name__, "f": {name: val(v) for name, v in vars(o).items()}})
        i += 1
    keep = {}
    if fresh:
        keep["c"] = {str(k): _graph_json(x) if k in _state.graphs else json.dumps(x) for k, x in fresh.items()}
    if _state.drops:
        keep["x"] = _state.drops
        _state.drops = []
    return json.dumps({"n": nodes, "v": out}), objs, fresh, json.dumps(keep) if keep else None


def _graph_json(nodes):
    """A kept tree or list as `{"n": table}`, its nodes naming each other by index."""
    at = {id(o): i for i, o in enumerate(nodes)}

    def val(v):
        return v if type(v) in _PRIM else {"@": at[id(v)]}

    return json.dumps({"n": [{"t": type(o).__name__, "f": {k: val(v) for k, v in vars(o).items()}} for o in nodes]})


def _decode(payload, objs, classes, fallback):
    table = payload["n"]
    v = payload["v"]
    if not table and type(v.get("r")) in _PRIM and "a" not in v:
        return v
    made = []
    # A copy, since setting a field on a kept node below makes the tests forget its tree.
    graphs = dict(_state.graphs)
    for e in table:
        if "o" in e:
            made.append(objs[e["o"]])
            continue
        if "k" in e:
            key, i = e["k"]
            made.append(graphs[key][i])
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
            if "#" in x:
                return graphs[x["#"]][x["i"]]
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


def _fast_args(args):
    """`args` for `fast`, with kept lists as the target's handles; None if any must go as JSON."""
    out = []
    for a in args:
        if type(a) in _PRIM:
            out.append(a)
            continue
        e = _state.kept.get(id(a))
        if e is None or e[3] is None or a != e[1]:
            return None
        out.append(e[3])
    return out


def _invoke(kind, name, handle, args, ret, classes):
    __tracebackhide__ = True
    target = _target()
    objs = ()
    fast = _fast_args(args)
    if fast is not None:
        r = target.fast(kind, name, handle, *fast)
        if type(r) in _PRIM:
            return r if kind == "new" or not ret else _coerce(r, ret)
        raw = json.loads(str(target.last))
    else:
        payload, objs, fresh, keep = _encode(args)
        raw = json.loads(str(target.invoke(kind, name, handle, payload, keep)))
        if fresh and hasattr(target, "ref"):
            for x in fresh.values():
                e = _state.kept.get(id(x))
                if e is not None:
                    e[3] = target.ref(e[2])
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
    # Trees the target changed; their nodes came back in the table and are set by now.
    for k in raw.get("x", ()):
        _forget_graph(k)
    for a, b in zip(args, back.get("a", ())):
        if b is not None:
            # The target's copy is stale now, so it gets the list again next time.
            _forget([id(a)])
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
