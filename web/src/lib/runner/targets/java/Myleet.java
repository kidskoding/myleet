// Lets the Python tests call a Java answer, like runtime.h does for C++. The runner sends each
// call's arguments as JSON (a flat table of nodes, then the values); the generated MyleetMain
// reads them into the types the learner's code takes with the readers here, and this writes
// the answer and the arguments back the same way. Nothing here uses getClass or getMessage,
// which TeaVM's class library doesn't offer to javac.

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.IdentityHashMap;
import java.util.List;
import java.util.function.Function;
import java.util.function.IntFunction;
import java.util.function.Supplier;

final class Myleet {
  private Myleet() {}

  static String errorName;
  static String errorMessage;

  static void fail(String name, String message) {
    if (errorName == null) {
      errorName = name;
      errorMessage = message;
    }
  }

  static boolean failed() {
    return errorName != null;
  }

  // TeaVM's Integer, Long and Double have no sum, so `Integer::sum` in the learner's code
  // is pointed here before it compiles (see java.ts).
  static int sum(int a, int b) {
    return a + b;
  }

  static long sum(long a, long b) {
    return a + b;
  }

  static double sum(double a, double b) {
    return a + b;
  }

  static final class Num {
    boolean ok;
    boolean whole;
    boolean big;
    long i;
    double d;
    String text = "";
  }

  static final class Parser {
    final char[] s;
    int p;
    final int end;

    Parser(char[] s, int p, int end) {
      this.s = s;
      this.p = p;
      this.end = end;
    }

    void ws() {
      while (p < end && (s[p] == ' ' || s[p] == '\n' || s[p] == '\t' || s[p] == '\r')) p++;
    }

    boolean peek(char c) {
      ws();
      return p < end && s[p] == c;
    }

    boolean eat(char c) {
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

    boolean lit(String w) {
      ws();
      int n = w.length();
      if (end - p < n) return false;
      for (int i = 0; i < n; i++) if (s[p + i] != w.charAt(i)) return false;
      p += n;
      return true;
    }

    int hex4() {
      int v = 0;
      for (int i = 0; i < 4 && p < end; i++, p++) v = v * 16 + Character.digit(s[p], 16);
      return v;
    }

    String str() {
      ws();
      if (p >= end || s[p] != '"') {
        bad();
        return "";
      }
      p++;
      int start = p;
      while (p < end && s[p] != '"' && s[p] != '\\') p++;
      if (p < end && s[p] == '"') return new String(s, start, p++ - start);
      StringBuilder b = new StringBuilder();
      b.append(s, start, p - start);
      while (p < end && s[p] != '"') {
        char c = s[p++];
        if (c != '\\') {
          b.append(c);
          continue;
        }
        char e = p < end ? s[p++] : 0;
        switch (e) {
          case 'n': b.append('\n'); break;
          case 't': b.append('\t'); break;
          case 'r': b.append('\r'); break;
          case 'b': b.append('\b'); break;
          case 'f': b.append('\f'); break;
          case 'u': b.append((char) hex4()); break;
          default: b.append(e);
        }
      }
      p++;
      return b.toString();
    }

    Num num() {
      Num n = new Num();
      ws();
      if (lit("NaN")) return special(n, Double.NaN, "nan");
      if (lit("Infinity")) return special(n, Double.POSITIVE_INFINITY, "inf");
      if (lit("-Infinity")) return special(n, Double.NEGATIVE_INFINITY, "-inf");
      int start = p;
      boolean frac = false;
      while (p < end) {
        char c = s[p];
        if (c == '.' || c == 'e' || c == 'E') frac = true;
        else if (!(c >= '0' && c <= '9') && c != '-' && c != '+') break;
        p++;
      }
      n.text = new String(s, start, p - start);
      if (n.text.isEmpty()) return n;
      try {
        n.d = Double.parseDouble(n.text);
      } catch (NumberFormatException e) {
        return n;
      }
      n.ok = true;
      if (!frac) {
        try {
          n.i = Long.parseLong(n.text);
          n.whole = true;
        } catch (NumberFormatException e) {
          n.big = true;
        }
      } else if (!Double.isInfinite(n.d) && n.d == Math.floor(n.d) && Math.abs(n.d) < 9.0e18) {
        n.i = (long) n.d;
        n.whole = true;
      }
      return n;
    }

    private static Num special(Num n, double d, String text) {
      n.ok = true;
      n.d = d;
      n.text = text;
      return n;
    }

    void skip() {
      ws();
      if (p >= end) {
        bad();
        return;
      }
      char c = s[p];
      if (c == '"') {
        str();
        return;
      }
      if (c == '[' || c == '{') {
        char close = c == '[' ? ']' : '}';
        p++;
        if (eat(close)) return;
        do {
          if (close == '}') {
            str();
            expect(':');
          }
          skip();
        } while (eat(','));
        expect(close);
        return;
      }
      if (lit("null") || lit("true") || lit("false")) return;
      if (!num().ok) bad();
    }
  }

  // Readers, one per type a parameter or a node field can have.

  static int i(Parser P) {
    if (P.lit("null")) {
      fail("TypeError", "a test passed None where your code takes an int");
      return 0;
    }
    if (P.lit("true")) return 1;
    if (P.lit("false")) return 0;
    Num n = P.num();
    if (!n.ok) {
      P.bad();
      return 0;
    }
    if (n.big || (n.whole && (n.i < Integer.MIN_VALUE || n.i > Integer.MAX_VALUE))) {
      fail("OverflowError", "a test passed " + n.text + ", which doesn't fit in an int. Try long");
    } else if (!n.whole) {
      fail("TypeError", "a test passed " + n.text + ", which isn't a whole number, where your code takes an int");
    }
    return (int) n.i;
  }

  static long l(Parser P) {
    if (P.lit("null")) {
      fail("TypeError", "a test passed None where your code takes a long");
      return 0;
    }
    if (P.lit("true")) return 1;
    if (P.lit("false")) return 0;
    Num n = P.num();
    if (!n.ok) {
      P.bad();
      return 0;
    }
    if (n.big) {
      fail("OverflowError", "a test passed " + n.text + ", which doesn't fit in a long");
    } else if (!n.whole) {
      fail("TypeError", "a test passed " + n.text + ", which isn't a whole number, where your code takes a long");
    }
    return n.i;
  }

  static double d(Parser P) {
    if (P.lit("null")) {
      fail("TypeError", "a test passed None where your code takes a double");
      return 0;
    }
    Num n = P.num();
    if (!n.ok) P.bad();
    return n.d;
  }

  static boolean b(Parser P) {
    if (P.lit("true")) return true;
    if (P.lit("false")) return false;
    Num n = P.num();
    if (n.ok && n.whole) return n.i != 0;
    P.bad();
    return false;
  }

  static String s(Parser P) {
    if (P.lit("null")) return null;
    return P.str();
  }

  static char c(Parser P) {
    String s = P.str();
    if (s.length() != 1) fail("TypeError", "a test passed \"" + s + "\" where your code takes a char");
    return s.isEmpty() ? 0 : s.charAt(0);
  }

  static Integer oi(Parser P) {
    return P.lit("null") ? null : i(P);
  }

  static Long ol(Parser P) {
    return P.lit("null") ? null : l(P);
  }

  static Double od(Parser P) {
    return P.lit("null") ? null : d(P);
  }

  static Boolean ob(Parser P) {
    return P.lit("null") ? null : b(P);
  }

  static <T> T arr(Parser P, IntFunction<T> make, Function<Parser, Object> el) {
    if (P.lit("null")) return null;
    ArrayList<Object> items = new ArrayList<>();
    P.expect('[');
    if (!P.eat(']')) {
      do items.add(el.apply(P));
      while (P.eat(',') && P.p < P.end);
      P.expect(']');
    }
    T out = make.apply(items.size());
    if (out instanceof Object[]) {
      Object[] o = (Object[]) out;
      for (int k = 0; k < o.length; k++) o[k] = items.get(k);
    }
    return out;
  }

  static int[] ia(Parser P) {
    if (P.lit("null")) return null;
    int[] v = new int[8];
    int n = 0;
    P.expect('[');
    if (!P.eat(']')) {
      do {
        if (n == v.length) v = Arrays.copyOf(v, n * 2);
        v[n++] = i(P);
      } while (P.eat(',') && P.p < P.end);
      P.expect(']');
    }
    return Arrays.copyOf(v, n);
  }

  static long[] la(Parser P) {
    if (P.lit("null")) return null;
    long[] v = new long[8];
    int n = 0;
    P.expect('[');
    if (!P.eat(']')) {
      do {
        if (n == v.length) v = Arrays.copyOf(v, n * 2);
        v[n++] = l(P);
      } while (P.eat(',') && P.p < P.end);
      P.expect(']');
    }
    return Arrays.copyOf(v, n);
  }

  static double[] da(Parser P) {
    if (P.lit("null")) return null;
    double[] v = new double[8];
    int n = 0;
    P.expect('[');
    if (!P.eat(']')) {
      do {
        if (n == v.length) v = Arrays.copyOf(v, n * 2);
        v[n++] = d(P);
      } while (P.eat(',') && P.p < P.end);
      P.expect(']');
    }
    return Arrays.copyOf(v, n);
  }

  static boolean[] ba(Parser P) {
    if (P.lit("null")) return null;
    ArrayList<Object> items = items(P, Myleet::b);
    boolean[] v = new boolean[items.size()];
    for (int k = 0; k < v.length; k++) v[k] = (Boolean) items.get(k);
    return v;
  }

  static char[] ca(Parser P) {
    if (P.lit("null")) return null;
    ArrayList<Object> items = items(P, Myleet::c);
    char[] v = new char[items.size()];
    for (int k = 0; k < v.length; k++) v[k] = (Character) items.get(k);
    return v;
  }

  static String[] sa(Parser P) {
    if (P.lit("null")) return null;
    ArrayList<Object> items = items(P, Myleet::s);
    String[] v = new String[items.size()];
    for (int k = 0; k < v.length; k++) v[k] = (String) items.get(k);
    return v;
  }

  static <T> List<T> list(Parser P, Function<Parser, T> el) {
    if (P.lit("null")) return null;
    ArrayList<T> v = new ArrayList<>();
    P.expect('[');
    if (!P.eat(']')) {
      do v.add(el.apply(P));
      while (P.eat(',') && P.p < P.end);
      P.expect(']');
    }
    return v;
  }

  private static ArrayList<Object> items(Parser P, Function<Parser, Object> el) {
    ArrayList<Object> v = new ArrayList<>();
    P.expect('[');
    if (!P.eat(']')) {
      do v.add(el.apply(P));
      while (P.eat(',') && P.p < P.end);
      P.expect(']');
    }
    return v;
  }

  // Nodes. MyleetMain lists one NodeType per node class the problem hands over.

  interface NodeType {
    String name();

    Object make();

    boolean is(Object o);

    boolean read(Object node, String field, Parser P);

    void write(Writer W, Object node);

    /** Copies the node's fields into `s` from `at`, to tell later whether a call changed it. */
    void snap(Object node, Object[] s, int at);

    boolean same(Object node, Object[] s, int at);

    int fields();
  }

  static NodeType[] types = new NodeType[0];
  static ArrayList<Object> made = new ArrayList<>();
  static ArrayList<NodeType> madeTypes = new ArrayList<>();
  static IdentityHashMap<Object, Integer> origin = new IdentityHashMap<>();

  private static Object nodeAt(int k, NodeType t) {
    while (made.size() <= k) {
      made.add(null);
      madeTypes.add(null);
    }
    Object n = made.get(k);
    if (n == null) {
      n = t.make();
      made.set(k, n);
      madeTypes.set(k, t);
      origin.put(n, k);
    } else if (madeTypes.get(k) != t) {
      fail("TypeError", "a test passed a " + madeTypes.get(k).name() + " where your code takes a " + t.name());
      return null;
    }
    return n;
  }

  static Object node(Parser P, int type) {
    if (P.lit("null")) return null;
    P.expect('{');
    String k = P.str();
    P.expect(':');
    Num n = P.num();
    if (k.equals("#") && n.whole) {
      // A node of a kept tree: `{"#": key, "i": index}`.
      P.expect(',');
      if (!P.str().equals("i")) {
        P.bad();
        return null;
      }
      P.expect(':');
      Num i = P.num();
      P.expect('}');
      if (!i.whole) {
        P.bad();
        return null;
      }
      return graphNode((int) n.i, (int) i.i, types[type]);
    }
    P.expect('}');
    if (!k.equals("@") || !n.whole) {
      P.bad();
      return null;
    }
    return nodeAt((int) n.i, types[type]);
  }

  // Reads `{"n": [{"t": name, "f": {fields}}, ...], "v": ` up to the values.
  static void readTable(Parser P) {
    P.expect('{');
    if (!P.str().equals("n")) P.bad();
    P.expect(':');
    readNodes(P);
    P.expect(',');
    if (!P.str().equals("v")) P.bad();
    P.expect(':');
  }

  static void readNodes(Parser P) {
    P.expect('[');
    int k = 0;
    if (!P.eat(']')) {
      do {
        P.expect('{');
        String tk = P.str();
        P.expect(':');
        String name = P.str();
        NodeType t = null;
        for (NodeType x : types) if (x.name().equals(name)) t = x;
        if (!tk.equals("t") || t == null) {
          fail("TypeError", "a test passed a " + name + ", which this problem's code doesn't define");
          P.p = P.end;
          return;
        }
        Object node = nodeAt(k, t);
        P.expect(',');
        if (!P.str().equals("f")) {
          P.bad();
          return;
        }
        P.expect(':');
        P.expect('{');
        if (!P.eat('}')) {
          do {
            String f = P.str();
            P.expect(':');
            if (!t.read(node, f, P)) P.skip();
          } while (P.eat(','));
          P.expect('}');
        }
        P.expect('}');
        k++;
      } while (P.eat(',') && P.p < P.end);
      P.expect(']');
    }
  }

  // A kept tree or linked list (see bridge.py). The learner gets these very nodes, so after
  // each call their fields are compared with `snap` to see whether the code changed them.
  static final class Graph {
    Object[] nodes;
    NodeType[] types;
    Object[] snap;
    int[] at;
    boolean alive = true;
    int checked;
  }

  static final HashMap<Integer, Graph> graphs = new HashMap<>();
  static final IdentityHashMap<Object, int[]> graphAt = new IdentityHashMap<>();
  static final ArrayList<Integer> callGraphs = new ArrayList<>();
  static int calls;

  static boolean inCall(int k) {
    for (int c : callGraphs) if (c == k) return true;
    return false;
  }

  /** Key and index of a node from a kept tree this call was handed and left as it was. */
  static int[] keptNode(Object o) {
    if (graphAt.isEmpty()) return null;
    int[] g = graphAt.get(o);
    if (g == null || !inCall(g[0])) return null;
    Graph gr = graphs.get(g[0]);
    return gr != null && gr.alive ? g : null;
  }

  static Object graphNode(int k, int i, NodeType t) {
    Graph g = useGraph(k);
    if (g == null || i < 0 || i >= g.nodes.length) {
      fail("RuntimeError", "the runner lost a tree it was keeping");
      return null;
    }
    if (g.types[i] != t) {
      fail("TypeError", "a test passed a " + g.types[i].name() + " where your code takes a " + t.name());
      return null;
    }
    return g.nodes[i];
  }

  static void dropGraph(int k) {
    Graph g = graphs.remove(k);
    if (g != null) for (Object o : g.nodes) graphAt.remove(o);
  }

  static void snapshot(Graph g) {
    for (int i = 0; i < g.nodes.length; i++) g.types[i].snap(g.nodes[i], g.snap, g.at[i]);
  }

  static boolean unchanged(Graph g) {
    for (int i = 0; i < g.nodes.length; i++) if (!g.types[i].same(g.nodes[i], g.snap, g.at[i])) return false;
    return true;
  }

  // Makes the nodes of the tree kept under `k` from its JSON, `{"n": table}`.
  static Graph buildGraph(int k) {
    dropGraph(k);
    String json = keptJson.get(k);
    if (json == null) return null;
    ArrayList<Object> outer = made;
    ArrayList<NodeType> outerTypes = madeTypes;
    IdentityHashMap<Object, Integer> outerOrigin = origin;
    made = new ArrayList<>();
    madeTypes = new ArrayList<>();
    origin = new IdentityHashMap<>();
    char[] c = json.toCharArray();
    Parser Q = new Parser(c, 0, c.length);
    Q.expect('{');
    if (!Q.str().equals("n")) Q.bad();
    Q.expect(':');
    readNodes(Q);
    Graph g = new Graph();
    g.nodes = made.toArray();
    g.types = madeTypes.toArray(new NodeType[0]);
    made = outer;
    madeTypes = outerTypes;
    origin = outerOrigin;
    if (failed()) return null;
    g.at = new int[g.nodes.length];
    int size = 0;
    for (int i = 0; i < g.nodes.length; i++) {
      if (g.nodes[i] == null) {
        fail("RuntimeError", "the runner lost a tree it was keeping");
        return null;
      }
      g.at[i] = size;
      size += g.types[i].fields();
      graphAt.put(g.nodes[i], new int[] {k, i});
    }
    g.snap = new Object[size];
    snapshot(g);
    g.checked = calls - 1;
    graphs.put(k, g);
    return g;
  }

  // The tree kept under `k`, built on first use. If other calls ran since it was last checked,
  // code from one of them may have held on to it and changed it, so it is checked again.
  static Graph useGraph(int k) {
    Graph g = graphs.get(k);
    if (g == null) g = buildGraph(k);
    if (g == null || inCall(k)) return g;
    if (g.checked != calls - 1 && !unchanged(g)) g = buildGraph(k);
    if (g != null) callGraphs.add(k);
    return g;
  }

  // After a call: the keys of the trees it changed, which the tests take back and forget.
  static ArrayList<Integer> checkGraphs() {
    ArrayList<Integer> changed = new ArrayList<>();
    for (int k : callGraphs) {
      Graph g = graphs.get(k);
      if (g == null) continue;
      if (unchanged(g)) g.checked = calls;
      else {
        g.alive = false;
        changed.add(k);
      }
    }
    return changed;
  }

  static final class Writer {
    final StringBuilder s = new StringBuilder();
    final IdentityHashMap<Object, Integer> ids = new IdentityHashMap<>();
    final ArrayList<Object> queue = new ArrayList<>();
    final ArrayList<NodeType> queueTypes = new ArrayList<>();

    void key(String k) {
      if (s.charAt(s.length() - 1) != '{') s.append(',');
      str(k);
      s.append(':');
    }

    void str(String v) {
      s.append('"');
      for (int k = 0; k < v.length(); k++) {
        char c = v.charAt(k);
        switch (c) {
          case '"': s.append("\\\""); break;
          case '\\': s.append("\\\\"); break;
          case '\n': s.append("\\n"); break;
          case '\t': s.append("\\t"); break;
          case '\r': s.append("\\r"); break;
          default:
            if (c < 0x20) {
              String h = Integer.toHexString(c);
              s.append("\\u");
              for (int z = h.length(); z < 4; z++) s.append('0');
              s.append(h);
            } else s.append(c);
        }
      }
      s.append('"');
    }

    void num(double d) {
      if (Double.isNaN(d)) s.append("NaN");
      else if (Double.isInfinite(d)) s.append(d > 0 ? "Infinity" : "-Infinity");
      else s.append(Double.toString(d));
    }

    /** Any value the learner's code hands back: boxed primitives, arrays, collections, nodes. */
    void any(Object v) {
      if (v == null) s.append("null");
      else if (v instanceof Boolean) s.append(((Boolean) v) ? "true" : "false");
      else if (v instanceof Double || v instanceof Float) num(((Number) v).doubleValue());
      else if (v instanceof Number) s.append(((Number) v).longValue());
      else if (v instanceof Character) str(String.valueOf((char) (Character) v));
      else if (v instanceof String) str((String) v);
      else if (v instanceof int[]) {
        int[] a = (int[]) v;
        s.append('[');
        for (int k = 0; k < a.length; k++) {
          if (k > 0) s.append(',');
          s.append(a[k]);
        }
        s.append(']');
      } else if (v instanceof long[]) {
        long[] a = (long[]) v;
        s.append('[');
        for (int k = 0; k < a.length; k++) {
          if (k > 0) s.append(',');
          s.append(a[k]);
        }
        s.append(']');
      } else if (v instanceof double[]) {
        double[] a = (double[]) v;
        s.append('[');
        for (int k = 0; k < a.length; k++) {
          if (k > 0) s.append(',');
          num(a[k]);
        }
        s.append(']');
      } else if (v instanceof boolean[]) {
        boolean[] a = (boolean[]) v;
        s.append('[');
        for (int k = 0; k < a.length; k++) s.append(k > 0 ? "," : "").append(a[k] ? "true" : "false");
        s.append(']');
      } else if (v instanceof char[]) {
        char[] a = (char[]) v;
        s.append('[');
        for (int k = 0; k < a.length; k++) {
          if (k > 0) s.append(',');
          str(String.valueOf(a[k]));
        }
        s.append(']');
      } else if (v instanceof Object[]) {
        Object[] a = (Object[]) v;
        s.append('[');
        for (int k = 0; k < a.length; k++) {
          if (k > 0) s.append(',');
          any(a[k]);
        }
        s.append(']');
      } else if (v instanceof Iterable) {
        s.append('[');
        boolean first = true;
        for (Object x : (Iterable<?>) v) {
          if (!first) s.append(',');
          first = false;
          any(x);
        }
        s.append(']');
      } else {
        NodeType t = null;
        for (NodeType x : types) if (x.is(v)) t = x;
        if (t == null) {
          fail("TypeError", "your code returned a value the tests can't read. Return the type from the starter code");
          s.append("null");
          return;
        }
        int[] g = keptNode(v);
        if (g != null) {
          s.append("{\"#\":").append(g[0]).append(",\"i\":").append(g[1]).append('}');
          return;
        }
        Integer id = ids.get(v);
        if (id == null) {
          id = queue.size();
          ids.put(v, id);
          queue.add(v);
          queueTypes.add(t);
        }
        s.append("{\"@\":").append((int) id).append('}');
      }
    }
  }

  // Lists the tests pass again and again (see bridge.py): their JSON by key, and the values
  // read from it once per type, so a call that names one copies it instead of parsing it.
  static final HashMap<Integer, String> keptJson = new HashMap<>();
  static final HashMap<Integer, HashMap<String, Object>> keptValues = new HashMap<>();

  static void keep(int key, String json) {
    forget(key);
    keptJson.put(key, json);
  }

  static void forget(int key) {
    dropGraph(key);
    keptJson.remove(key);
    keptValues.remove(key);
  }

  /** An argument, or a copy of the kept list it names as `{"#": key}`, noting that list in `kept`. */
  static <T> T arg(Parser P, String tag, Function<Parser, T> read, Object[] kept, int at) {
    int mark = P.p;
    if (!(P.eat('{') && P.lit("\"#\""))) {
      P.p = mark;
      return read.apply(P);
    }
    P.expect(':');
    int key = i(P);
    P.expect('}');
    HashMap<String, Object> byType = keptValues.computeIfAbsent(key, x -> new HashMap<>());
    Object v = byType.get(tag);
    if (v == null) {
      String json = keptJson.get(key);
      if (json == null) {
        fail("RuntimeError", "the runner lost a list it was keeping");
        return null;
      }
      char[] c = json.toCharArray();
      v = read.apply(new Parser(c, 0, c.length));
      if (failed()) return null;
      byType.put(tag, v);
    }
    kept[at] = v;
    return (T) copy(v);
  }

  static Object copy(Object v) {
    if (v instanceof int[]) return ((int[]) v).clone();
    if (v instanceof long[]) return ((long[]) v).clone();
    if (v instanceof double[]) return ((double[]) v).clone();
    if (v instanceof boolean[]) return ((boolean[]) v).clone();
    if (v instanceof char[]) return ((char[]) v).clone();
    if (v instanceof Object[]) {
      Object[] a = ((Object[]) v).clone();
      for (int k = 0; k < a.length; k++) a[k] = copy(a[k]);
      return a;
    }
    return v;
  }

  static boolean same(Object a, Object b) {
    return Arrays.deepEquals(new Object[] {a}, new Object[] {b});
  }

  // The call being made: MyleetMain reads its arguments and hands over the call itself, which
  // `go` runs on its own so the runner times only the learner's code.
  static Supplier<Object> pending;
  static Object[] args = new Object[0];
  static Object[] kept = new Object[0];
  static boolean constructs;
  static Object result;
  static Throwable thrown;
  static final ArrayList<Object> handles = new ArrayList<>();

  static void prepare(Object[] deepArgs, Object[] keptArgs, boolean isNew, Supplier<Object> call) {
    args = deepArgs;
    kept = keptArgs;
    constructs = isNew;
    pending = call;
  }

  static Object handle(int h) {
    return h >= 0 && h < handles.size() ? handles.get(h) : null;
  }

  static void begin() {
    errorName = null;
    errorMessage = null;
    made.clear();
    madeTypes.clear();
    origin.clear();
    callGraphs.clear();
    calls++;
    pending = null;
    result = null;
    thrown = null;
    args = new Object[0];
    kept = new Object[0];
  }

  static void go() {
    if (pending == null) return;
    try {
      result = pending.get();
    } catch (Throwable t) {
      thrown = t;
    }
  }

  static String errorJson(String name, String message) {
    Writer W = new Writer();
    W.s.append("{\"error\":{\"name\":");
    W.str(name);
    W.s.append(",\"message\":");
    W.str(message);
    W.s.append("}}");
    return W.s.toString();
  }

  /** What `toString` says of an exception the learner's code threw, as a name and a message. */
  static String thrownJson(Throwable t) {
    String said = String.valueOf(t);
    int colon = said.indexOf(": ");
    String cls = colon < 0 ? said : said.substring(0, colon);
    String name = cls.substring(cls.lastIndexOf('.') + 1);
    String message = colon < 0 ? "" : said.substring(colon + 2);
    if (message.isEmpty()) message = HINTS.getOrDefault(name, "your code threw it");
    return errorJson(name, message);
  }

  static final HashMap<String, String> HINTS = new HashMap<>();

  static {
    HINTS.put("NullPointerException", "your code used something that is null, often a node past the end of a list or tree");
    HINTS.put("ArrayIndexOutOfBoundsException", "an index past the end of an array");
    HINTS.put("ArithmeticException", "/ by zero");
    HINTS.put("ClassCastException", "your code cast a value to a type it doesn't have");
    HINTS.put("IndexOutOfBoundsException", "an index past the end of a list or string");
    HINTS.put("StringIndexOutOfBoundsException", "an index past the end of a string");
    HINTS.put("NoSuchElementException", "your code asked an empty collection for an element, often pop or peek on an empty stack or queue");
    HINTS.put("ConcurrentModificationException", "your code changed a collection while looping over it");
    HINTS.put("UnsupportedOperationException", "your code changed a collection that can't change, such as one from List.of or Arrays.asList");
    HINTS.put("NumberFormatException", "a string that isn't a number went to parseInt");
  }

  /** `{"n": table, "v": {values}}` for the call just made, or its error. */
  static String finish() {
    if (thrown != null) return thrownJson(thrown);
    if (failed()) return errorJson(errorName, errorMessage);
    ArrayList<Integer> changed = checkGraphs();
    Writer W = new Writer();
    W.s.append('{');
    if (constructs) {
      handles.add(result);
      W.key("h");
      W.s.append(handles.size() - 1);
    } else {
      W.key("r");
      W.any(result);
    }
    boolean deep = false;
    for (Object a : args) deep |= a != null;
    if (deep) {
      W.key("a");
      W.s.append('[');
      for (int k = 0; k < args.length; k++) {
        if (k > 0) W.s.append(',');
        Object a = args[k];
        if (a == null || (k < kept.length && kept[k] != null && same(a, kept[k]))) W.s.append("null");
        else W.any(a);
      }
      W.s.append(']');
    }
    W.s.append('}');
    String values = W.s.toString();
    StringBuilder table = new StringBuilder("[");
    // Writing a node's fields can find more nodes, which join the queue.
    for (int k = 0; k < W.queue.size(); k++) {
      Object node = W.queue.get(k);
      W.s.setLength(0);
      W.s.append('{');
      W.queueTypes.get(k).write(W, node);
      W.s.append('}');
      if (k > 0) table.append(',');
      table.append("{\"t\":\"").append(W.queueTypes.get(k).name()).append('"');
      int[] g = graphAt.get(node);
      Integer o = origin.get(node);
      // A node of a tree the call changed goes back to the tests' own node.
      if (g != null && inCall(g[0])) table.append(",\"k\":[").append(g[0]).append(',').append(g[1]).append(']');
      else if (o != null) table.append(",\"o\":").append((int) o);
      table.append(",\"f\":").append(W.s.toString()).append('}');
    }
    table.append(']');
    if (failed()) return errorJson(errorName, errorMessage);
    StringBuilder x = new StringBuilder();
    for (int k : changed) {
      x.append(x.length() == 0 ? ",\"x\":[" : ",").append(k);
      dropGraph(k);
      keptJson.remove(k);
      keptValues.remove(k);
    }
    if (x.length() > 0) x.append(']');
    return "{\"n\":" + table + ",\"v\":" + values + x + "}";
  }
}
