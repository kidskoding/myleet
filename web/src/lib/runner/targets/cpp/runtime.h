// Lets the Python tests call a C++ answer. The runner sends each call's arguments as JSON
// (a flat table of nodes, then the values), this reads them straight into the types the
// learner's code takes, and writes the answer and the arguments back the same way.
// cpp.ts generates the rest: the node structs, one NodeType<T> per node, and the dispatch.

#pragma once
#include <cctype>
#include <cerrno>
#include <cmath>
#include <cstdarg>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <iostream>
#include <limits>
#include <optional>
#include <string>
#include <tuple>
#include <type_traits>
#include <unordered_map>
#include <utility>
#include <vector>

extern "C" double myleet_now(void) __attribute__((import_module("env"), import_name("myleet_now")));

namespace myleet {

inline std::string error_name, error_message;

inline void fail(const char* name, std::string message) {
  if (error_name.empty()) {
    error_name = name;
    error_message = std::move(message);
  }
}

inline bool failed() { return !error_name.empty(); }

template <class T> struct NodeType;  // name, make, read_field, write_fields: generated per node

struct Made {
  void* ptr;
  const char* type;
};
inline std::vector<Made> made;
inline std::unordered_map<const void*, int> origin;

struct Parser {
  const char* p;
  const char* end;

  void ws() {
    while (p < end && (*p == ' ' || *p == '\n' || *p == '\t' || *p == '\r')) p++;
  }
  bool peek(char c) {
    ws();
    return p < end && *p == c;
  }
  bool eat(char c) {
    if (!peek(c)) return false;
    p++;
    return true;
  }
  void expect(char c) {
    if (!eat(c)) bad();
  }
  void bad() {
    fail("RuntimeError", "the runner sent arguments it couldn't read");
    p = end;
  }
  bool lit(const char* w) {
    ws();
    size_t n = std::strlen(w);
    if ((size_t)(end - p) >= n && std::memcmp(p, w, n) == 0) {
      p += n;
      return true;
    }
    return false;
  }

  static void utf8(std::string& s, unsigned c) {
    if (c < 0x80) s += (char)c;
    else if (c < 0x800) s += (char)(0xC0 | (c >> 6)), s += (char)(0x80 | (c & 0x3F));
    else if (c < 0x10000) s += (char)(0xE0 | (c >> 12)), s += (char)(0x80 | ((c >> 6) & 0x3F)), s += (char)(0x80 | (c & 0x3F));
    else s += (char)(0xF0 | (c >> 18)), s += (char)(0x80 | ((c >> 12) & 0x3F)), s += (char)(0x80 | ((c >> 6) & 0x3F)), s += (char)(0x80 | (c & 0x3F));
  }
  unsigned hex4() {
    unsigned v = 0;
    for (int i = 0; i < 4 && p < end; i++, p++) v = v * 16 + (unsigned)(isdigit(*p) ? *p - '0' : (tolower(*p) - 'a' + 10));
    return v;
  }
  std::string str() {
    std::string s;
    ws();
    if (p >= end || *p != '"') {
      bad();
      return s;
    }
    p++;
    while (p < end && *p != '"') {
      if (*p != '\\') {
        s += *p++;
        continue;
      }
      p++;
      char c = p < end ? *p++ : 0;
      switch (c) {
        case 'n': s += '\n'; break;
        case 't': s += '\t'; break;
        case 'r': s += '\r'; break;
        case 'b': s += '\b'; break;
        case 'f': s += '\f'; break;
        case 'u': {
          unsigned u = hex4();
          if (u >= 0xD800 && u < 0xDC00 && end - p >= 6 && p[0] == '\\' && p[1] == 'u') {
            p += 2;
            unsigned lo = hex4();
            u = 0x10000 + ((u - 0xD800) << 10) + (lo - 0xDC00);
          }
          utf8(s, u);
          break;
        }
        default: s += c;
      }
    }
    p++;
    return s;
  }

  // A JSON number: `whole` is true for an integer that fits in `i`.
  struct Num {
    bool ok = false, whole = false, big = false;
    long long i = 0;
    double d = 0;
    std::string text;
  };
  Num num() {
    Num n;
    ws();
    if (lit("NaN")) return n.ok = true, n.d = NAN, n.text = "nan", n;
    if (lit("Infinity")) return n.ok = true, n.d = INFINITY, n.text = "inf", n;
    if (lit("-Infinity")) return n.ok = true, n.d = -INFINITY, n.text = "-inf", n;
    const char* s = p;
    while (p < end && (isdigit(*p) || *p == '-' || *p == '+' || *p == '.' || *p == 'e' || *p == 'E')) p++;
    n.text.assign(s, p);
    if (n.text.empty()) return n;
    n.ok = true;
    n.d = std::strtod(n.text.c_str(), nullptr);
    if (n.text.find_first_of(".eE") == std::string::npos) {
      errno = 0;
      n.i = std::strtoll(n.text.c_str(), nullptr, 10);
      n.whole = errno == 0;
      n.big = !n.whole;
    } else if (std::isfinite(n.d) && n.d == std::floor(n.d) && std::fabs(n.d) < 9.0e18) {
      n.i = (long long)n.d;
      n.whole = true;
    }
    return n;
  }

  void skip() {
    ws();
    if (p >= end) return bad();
    if (*p == '"') return (void)str();
    if (*p == '[' || *p == '{') {
      char close = *p == '[' ? ']' : '}';
      p++;
      if (eat(close)) return;
      do {
        if (close == '}') str(), expect(':');
        skip();
      } while (eat(','));
      return expect(close);
    }
    if (lit("null") || lit("true") || lit("false")) return;
    if (!num().ok) bad();
  }
};

struct Writer {
  std::string s;
  void raw(const char* t) { s += t; }
  void str(const std::string& v) {
    s += '"';
    for (unsigned char c : v) {
      switch (c) {
        case '"': s += "\\\""; break;
        case '\\': s += "\\\\"; break;
        case '\n': s += "\\n"; break;
        case '\t': s += "\\t"; break;
        case '\r': s += "\\r"; break;
        default:
          if (c < 0x20) {
            char b[8];
            std::snprintf(b, sizeof b, "\\u%04x", c);
            s += b;
          } else s += (char)c;
      }
    }
    s += '"';
  }
  void key(const char* k) {
    if (s.back() != '{') s += ',';
    str(k);
    s += ':';
  }
  // Nodes met while writing values; their fields are written after, as the table.
  std::unordered_map<const void*, int> ids;
  std::vector<std::pair<const void*, void (*)(Writer&, const void*)>> queue;
  std::vector<const char*> types;
};

template <class T, class = void> struct Conv;

template <class T> constexpr bool is_node_ptr = false;
template <class T> constexpr bool is_node_ptr<T*> = true;

template <class T> constexpr bool deep = false;  // whether an argument can change in place
template <class T> constexpr bool deep<std::vector<T>> = true;
template <class T> constexpr bool deep<T*> = true;
template <class T> constexpr bool deep<std::optional<T>> = deep<T>;

template <> struct Conv<bool> {
  static bool read(Parser& P) {
    if (P.lit("true")) return true;
    if (P.lit("false")) return false;
    auto n = P.num();
    if (n.ok && n.whole) return n.i != 0;
    P.bad();
    return false;
  }
  static void write(Writer& W, bool v) { W.raw(v ? "true" : "false"); }
};

template <> struct Conv<char> {
  static char read(Parser& P) {
    std::string s = P.str();
    if (s.size() != 1) fail("TypeError", "a test passed \"" + s + "\" where your code takes a char");
    return s.empty() ? 0 : s[0];
  }
  static void write(Writer& W, char v) { W.str(std::string(1, v)); }
};

template <class T> struct Conv<T, std::enable_if_t<std::is_integral_v<T> && !std::is_same_v<T, bool> && !std::is_same_v<T, char>>> {
  static T read(Parser& P) {
    if (P.lit("true")) return 1;
    if (P.lit("false")) return 0;
    auto n = P.num();
    if (!n.ok) return P.bad(), 0;
    bool fits;
    if constexpr (std::is_signed_v<T>) fits = n.whole && n.i >= (long long)std::numeric_limits<T>::min() && n.i <= (long long)std::numeric_limits<T>::max();
    else fits = n.whole && n.i >= 0 && (unsigned long long)n.i <= (unsigned long long)std::numeric_limits<T>::max();
    if (n.big || (n.whole && !fits)) fail("OverflowError", "a test passed " + n.text + ", which doesn't fit in the parameter's type. Try long long");
    else if (!n.whole) fail("TypeError", "a test passed " + n.text + ", which isn't a whole number, where your code takes an integer");
    return (T)n.i;
  }
  static void write(Writer& W, T v) { W.s += std::to_string(v); }
};

template <class T> struct Conv<T, std::enable_if_t<std::is_floating_point_v<T>>> {
  static T read(Parser& P) {
    auto n = P.num();
    if (!n.ok) P.bad();
    return (T)n.d;
  }
  static void write(Writer& W, T v) {
    if (!std::isfinite((double)v)) return W.raw(std::isnan((double)v) ? "NaN" : v > 0 ? "Infinity" : "-Infinity");
    char b[32];
    std::snprintf(b, sizeof b, "%.17g", (double)v);
    W.s += b;
    if (!std::strpbrk(b, ".eE")) W.s += ".0";
  }
};

template <> struct Conv<std::string> {
  static std::string read(Parser& P) { return P.str(); }
  static void write(Writer& W, const std::string& v) { W.str(v); }
};

template <class T> struct Conv<std::vector<T>> {
  static std::vector<T> read(Parser& P) {
    std::vector<T> v;
    if (P.lit("null")) return v;
    P.expect('[');
    if (P.eat(']')) return v;
    do v.push_back(Conv<T>::read(P));
    while (P.eat(',') && P.p < P.end);
    P.expect(']');
    return v;
  }
  static void write(Writer& W, const std::vector<T>& v) {
    W.s += '[';
    for (size_t i = 0; i < v.size(); i++) {
      if (i) W.s += ',';
      Conv<T>::write(W, v[i]);
    }
    W.s += ']';
  }
};

template <> struct Conv<std::vector<bool>> {
  static std::vector<bool> read(Parser& P) {
    std::vector<bool> v;
    if (P.lit("null")) return v;
    P.expect('[');
    if (P.eat(']')) return v;
    do v.push_back(Conv<bool>::read(P));
    while (P.eat(',') && P.p < P.end);
    P.expect(']');
    return v;
  }
  static void write(Writer& W, const std::vector<bool>& v) {
    W.s += '[';
    for (size_t i = 0; i < v.size(); i++) W.raw(i ? (v[i] ? ",true" : ",false") : (v[i] ? "true" : "false"));
    W.s += ']';
  }
};

template <class T> struct Conv<std::optional<T>> {
  static std::optional<T> read(Parser& P) {
    if (P.lit("null")) return std::nullopt;
    return Conv<T>::read(P);
  }
  static void write(Writer& W, const std::optional<T>& v) {
    if (!v) return W.raw("null");
    Conv<T>::write(W, *v);
  }
};

template <class T> T* node_at(int k) {
  if (k < 0) return nullptr;
  if ((size_t)k >= made.size()) made.resize(k + 1, Made{nullptr, nullptr});
  if (!made[k].ptr) {
    T* n = NodeType<T>::make();
    made[k] = {n, NodeType<T>::name};
    origin[n] = k;
  } else if (std::strcmp(made[k].type, NodeType<T>::name) != 0) {
    fail("TypeError", std::string("a test passed a ") + made[k].type + " where your code takes a " + NodeType<T>::name);
    return nullptr;
  }
  return (T*)made[k].ptr;
}

template <class T> struct Conv<T*, std::enable_if_t<std::is_class_v<T>>> {
  static T* read(Parser& P) {
    if (P.lit("null")) return nullptr;
    P.expect('{');
    std::string k = P.str();
    P.expect(':');
    auto n = P.num();
    P.expect('}');
    if (k != "@" || !n.whole) return P.bad(), nullptr;
    return node_at<T>((int)n.i);
  }
  static void write(Writer& W, T* v) {
    if (!v) return W.raw("null");
    auto it = W.ids.find(v);
    int id;
    if (it != W.ids.end()) id = it->second;
    else {
      id = (int)W.queue.size();
      W.ids[v] = id;
      W.queue.push_back({v, [](Writer& w, const void* p) { NodeType<T>::write_fields(w, (const T*)p); }});
      W.types.push_back(NodeType<T>::name);
    }
    W.s += "{\"@\":" + std::to_string(id) + "}";
  }
};

// The node table: `{"t": name, "f": {fields}}` per node, read before the values.
using FieldReader = bool (*)(void* node, const std::string& field, Parser& P);
struct TypeInfo {
  const char* name;
  void* (*make)();
  FieldReader read_field;
};
std::vector<TypeInfo>& types();  // generated: one entry per node class

inline void read_table(Parser& P) {
  P.expect('{');
  if (P.str() != "n") return P.bad();
  P.expect(':');
  P.expect('[');
  int k = 0;
  if (!P.eat(']')) {
    do {
      P.expect('{');
      std::string tk = P.str();
      P.expect(':');
      std::string t = P.str();
      const TypeInfo* ti = nullptr;
      for (auto& x : types())
        if (t == x.name) ti = &x;
      if (tk != "t" || !ti) {
        fail("TypeError", "a test passed a " + t + ", which this problem's code doesn't define");
        return (void)(P.p = P.end);
      }
      if ((size_t)k >= made.size()) made.resize(k + 1, Made{nullptr, nullptr});
      if (!made[k].ptr) {
        made[k] = {ti->make(), ti->name};
        origin[made[k].ptr] = k;
      }
      void* node = made[k].ptr;
      P.expect(',');
      if (P.str() != "f") return P.bad();
      P.expect(':');
      P.expect('{');
      if (!P.eat('}')) {
        do {
          std::string f = P.str();
          P.expect(':');
          if (!ti->read_field(node, f, P)) P.skip();
        } while (P.eat(','));
        P.expect('}');
      }
      P.expect('}');
      k++;
    } while (P.eat(',') && P.p < P.end);
    P.expect(']');
  }
  P.expect(',');
  if (P.str() != "v") return P.bad();
  P.expect(':');
}

// Writes `{"n": table, "v": {values}}`: the values first, since they find the nodes.
template <class Fn> std::string reply(Fn write_values) {
  Writer W;
  W.s = "{";
  write_values(W);
  W.s += '}';
  std::string values = std::move(W.s);
  std::string table = "[";
  // Writing a node's fields can find more nodes, which join the queue.
  for (size_t i = 0; i < W.queue.size(); i++) {
    auto [node, fields] = W.queue[i];
    W.s = "{";
    fields(W, node);
    W.s += '}';
    if (i) table += ',';
    table += "{\"t\":\"";
    table += W.types[i];
    table += '"';
    auto o = origin.find(node);
    if (o != origin.end()) table += ",\"o\":" + std::to_string(o->second);
    table += ",\"f\":" + W.s + "}";
  }
  table += ']';
  return "{\"n\":" + table + ",\"v\":" + values + "}";
}

inline double used_ms = 0;

template <class F> struct Method;
template <class C, class R, class... A> struct Method<R (C::*)(A...)> {
  using Ret = R;
  using Args = std::tuple<std::decay_t<A>...>;
};
template <class C, class R, class... A> struct Method<R (C::*)(A...) const> : Method<R (C::*)(A...)> {};
template <class C, class R, class... A> struct Method<R (C::*)(A...) noexcept> : Method<R (C::*)(A...)> {};
template <class C, class R, class... A> struct Method<R (C::*)(A...) const noexcept> : Method<R (C::*)(A...)> {};
template <class R, class... A> struct Method<R (*)(A...)> {
  using Ret = R;
  using Args = std::tuple<std::decay_t<A>...>;
};

template <class T> struct AnyDeep;
template <class... A> struct AnyDeep<std::tuple<A...>> {
  static constexpr bool value = (deep<A> || ... || false);
};

template <class Tuple, size_t... I> void read_args(Parser& P, Tuple& t, std::index_sequence<I...>) {
  P.expect('[');
  bool first = true;
  auto one = [&](auto& slot) {
    if (!first) P.expect(',');
    first = false;
    slot = Conv<std::decay_t<decltype(slot)>>::read(P);
  };
  (one(std::get<I>(t)), ...);
  P.expect(']');
}

template <class Tuple, size_t... I> void write_args(Writer& W, Tuple& t, std::index_sequence<I...>) {
  W.key("a");
  W.s += '[';
  bool first = true;
  auto one = [&](auto& v) {
    if (!first) W.s += ',';
    first = false;
    Conv<std::decay_t<decltype(v)>>::write(W, v);
  };
  (one(std::get<I>(t)), ...);
  W.s += ']';
}

inline void flush() {
  std::cout.flush();
  std::fflush(stdout);
  std::fflush(stderr);
}

// Calls `f` (a method of `obj`, or a static function when obj is null) with arguments read
// from P, timing only the call itself.
template <class Obj, class F> std::string call(Obj* obj, F f, Parser& P) {
  using M = Method<F>;
  using Args = typename M::Args;
  using Idx = std::make_index_sequence<std::tuple_size_v<Args>>;
  Args args;
  read_args(P, args, Idx{});
  if (failed()) return "";
  auto invoke = [&](auto&... a) -> decltype(auto) {
    if constexpr (std::is_member_function_pointer_v<F>) return (obj->*f)(a...);
    else return f(a...);
  };
  constexpr bool any_deep = AnyDeep<Args>::value;
  double t0 = myleet_now();
  if constexpr (std::is_void_v<typename M::Ret>) {
    std::apply(invoke, args);
    used_ms += myleet_now() - t0;
    flush();
    return reply([&](Writer& W) {
      W.key("r");
      W.raw("null");
      if constexpr (any_deep) write_args(W, args, Idx{});
    });
  } else {
    std::decay_t<typename M::Ret> r = std::apply(invoke, args);
    used_ms += myleet_now() - t0;
    flush();
    return reply([&](Writer& W) {
      W.key("r");
      Conv<std::decay_t<typename M::Ret>>::write(W, r);
      if constexpr (any_deep) write_args(W, args, Idx{});
    });
  }
}

inline std::vector<void*> handles;

template <class T> int keep(T* obj) {
  handles.push_back(obj);
  return (int)handles.size() - 1;
}

inline std::string out;

}  // namespace myleet

extern "C" __attribute__((export_name("myleet_alloc"))) char* myleet_alloc(int n) { return (char*)std::malloc(n + 1); }
namespace myleet {
inline const char* ub = "";
}

// Undefined behavior the sanitizer checks for, named as LeetCode's runtime error would name it.
#define MYLEET_UB(check, text)                                                    \
  extern "C" void __ubsan_handle_##check##_minimal() { myleet::ub = text; __builtin_trap(); } \
  extern "C" void __ubsan_handle_##check##_minimal_abort() { myleet::ub = text; __builtin_trap(); }
MYLEET_UB(type_mismatch, "member access within null pointer, often ->next or ->val on a nullptr")
MYLEET_UB(add_overflow, "signed integer overflow in an addition. Try long long")
MYLEET_UB(sub_overflow, "signed integer overflow in a subtraction. Try long long")
MYLEET_UB(mul_overflow, "signed integer overflow in a multiplication. Try long long")
MYLEET_UB(negate_overflow, "signed integer overflow in a negation. Try long long")
MYLEET_UB(divrem_overflow, "signed integer overflow in a division")
MYLEET_UB(shift_out_of_bounds, "shift by a negative amount or by the type's width or more")
MYLEET_UB(out_of_bounds, "index out of bounds for a fixed-size array")
MYLEET_UB(missing_return, "a function reached its end without returning a value")
MYLEET_UB(builtin_unreachable, "your code reached __builtin_unreachable()")
#undef MYLEET_UB

// libc++'s hardening checks (an index past the end, top() of an empty stack) end here.
extern "C" [[noreturn]] void myleet_abort(const char* format, ...) {
  static char text[512];
  va_list args;
  va_start(args, format);
  std::vsnprintf(text, sizeof text, format, args);
  va_end(args);
  for (char* end = text + std::strlen(text); end > text && end[-1] == '\n';) *--end = 0;
  const char* why = std::strstr(text, "failed: ");
  myleet::ub = why ? why + 8 : text;
  __builtin_trap();
}

extern "C" __attribute__((export_name("myleet_ub"))) const char* myleet_ub() { return myleet::ub; }
extern "C" __attribute__((export_name("myleet_used_ms"))) double myleet_used_ms() { return myleet::used_ms; }
extern "C" __attribute__((export_name("myleet_reply_len"))) int myleet_reply_len() { return (int)myleet::out.size(); }

std::string myleet_dispatch(int kind, const std::string& name, int handle, myleet::Parser& P);

// kind: 0 call, 1 new, 2 method. `buf` holds the name, a NUL, then the JSON payload.
extern "C" __attribute__((export_name("myleet_invoke"))) const char* myleet_invoke(int kind, int handle, char* buf, int len) {
  using namespace myleet;
  error_name.clear();
  error_message.clear();
  made.clear();
  origin.clear();
  used_ms = 0;
  std::string name(buf);
  size_t at = name.size() + 1;
  Parser P{buf + at, buf + len};
  read_table(P);
  std::string r = failed() ? "" : myleet_dispatch(kind, name, handle, P);
  std::free(buf);
  if (failed()) {
    Writer W;
    W.s = "{\"error\":{\"name\":";
    W.str(error_name);
    W.s += ",\"message\":";
    W.str(error_message);
    W.s += "}}";
    r = W.s;
  }
  out = std::move(r);
  return out.c_str();
}
