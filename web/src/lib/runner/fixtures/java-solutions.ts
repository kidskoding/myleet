// Java answers to the same spread of problems as the C++ fixtures, written the way a LeetCode
// Java solver would. The foreign-language tests compile them and run the Python tests.

export const JAVA_SOLUTIONS: Record<string, string> = {
  "two-sum": `
class Solution {
    public int[] twoSum(int[] nums, int target) {
        Map<Integer, Integer> seen = new HashMap<>();
        for (int i = 0; i < nums.length; i++) {
            Integer j = seen.get(target - nums[i]);
            if (j != null) return new int[] {j, i};
            seen.put(nums[i], i);
        }
        return new int[0];
    }
}`,
  "rotate-image": `
class Solution {
    public void rotateImage(int[][] matrix) {
        int n = matrix.length;
        for (int i = 0; i < n; i++)
            for (int j = i + 1; j < n; j++) {
                int t = matrix[i][j];
                matrix[i][j] = matrix[j][i];
                matrix[j][i] = t;
            }
        for (int[] row : matrix)
            for (int i = 0, j = n - 1; i < j; i++, j--) {
                int t = row[i];
                row[i] = row[j];
                row[j] = t;
            }
    }
}`,
  "remove-duplicates-from-sorted-array": `
class Solution {
    public int removeDuplicates(int[] nums) {
        int k = 0;
        for (int x : nums)
            if (k == 0 || nums[k - 1] != x) nums[k++] = x;
        return k;
    }
}`,
  "median-of-two-sorted-arrays": `
class Solution {
    public double findMedianSortedArrays(int[] a, int[] b) {
        int[] m = IntStream.concat(Arrays.stream(a), Arrays.stream(b)).sorted().toArray();
        int n = m.length;
        return n % 2 == 1 ? m[n / 2] : (m[n / 2 - 1] + m[n / 2]) / 2.0;
    }
}`,
  "valid-parentheses": `
class Solution {
    public boolean isValid(String s) {
        Deque<Character> st = new ArrayDeque<>();
        for (char c : s.toCharArray()) {
            switch (c) {
                case '(' -> st.push(')');
                case '[' -> st.push(']');
                case '{' -> st.push('}');
                default -> {
                    if (st.isEmpty() || st.pop() != c) return false;
                }
            }
        }
        return st.isEmpty();
    }
}`,
  "group-anagrams": `
class Solution {
    public List<List<String>> groupAnagrams(String[] strs) {
        Map<String, List<String>> groups = new LinkedHashMap<>();
        for (String s : strs) {
            char[] k = s.toCharArray();
            Arrays.sort(k);
            groups.computeIfAbsent(new String(k), x -> new ArrayList<>()).add(s);
        }
        return new ArrayList<>(groups.values());
    }
}`,
  "number-of-islands": `
class Solution {
    public int numIslands(char[][] grid) {
        int count = 0;
        for (int r = 0; r < grid.length; r++)
            for (int c = 0; c < grid[r].length; c++)
                if (grid[r][c] == '1') {
                    count++;
                    sink(grid, r, c);
                }
        return count;
    }

    private void sink(char[][] g, int r, int c) {
        Deque<int[]> todo = new ArrayDeque<>();
        todo.push(new int[] {r, c});
        g[r][c] = '0';
        int[][] dirs = {{1, 0}, {-1, 0}, {0, 1}, {0, -1}};
        while (!todo.isEmpty()) {
            int[] at = todo.pop();
            for (int[] d : dirs) {
                int y = at[0] + d[0], x = at[1] + d[1];
                if (y >= 0 && x >= 0 && y < g.length && x < g[y].length && g[y][x] == '1') {
                    g[y][x] = '0';
                    todo.push(new int[] {y, x});
                }
            }
        }
    }
}`,
  "reverse-linked-list": `
class Solution {
    public ListNode reverseList(ListNode head) {
        ListNode prev = null;
        while (head != null) {
            ListNode next = head.next;
            head.next = prev;
            prev = head;
            head = next;
        }
        return prev;
    }
}`,
  "linked-list-cycle": `
class Solution {
    public boolean hasCycle(ListNode head) {
        ListNode slow = head, fast = head;
        while (fast != null && fast.next != null) {
            slow = slow.next;
            fast = fast.next.next;
            if (slow == fast) return true;
        }
        return false;
    }
}`,
  "intersection-of-two-linked-lists": `
class Solution {
    public ListNode getIntersectionNode(ListNode headA, ListNode headB) {
        ListNode a = headA, b = headB;
        while (a != b) {
            a = a != null ? a.next : headB;
            b = b != null ? b.next : headA;
        }
        return a;
    }
}`,
  "reorder-list": `
class Solution {
    public void reorderList(ListNode head) {
        List<ListNode> nodes = new ArrayList<>();
        for (ListNode n = head; n != null; n = n.next) nodes.add(n);
        int i = 0, j = nodes.size() - 1;
        while (i < j) {
            nodes.get(i).next = nodes.get(j);
            i++;
            if (i == j) break;
            nodes.get(j).next = nodes.get(i);
            j--;
        }
        if (!nodes.isEmpty()) nodes.get(i).next = null;
    }
}`,
  "merge-k-sorted-lists": `
class Solution {
    public ListNode mergeKLists(ListNode[] lists) {
        PriorityQueue<ListNode> pq = new PriorityQueue<>((a, b) -> Integer.compare(a.val, b.val));
        for (ListNode l : lists)
            if (l != null) pq.add(l);
        ListNode dummy = new ListNode();
        ListNode tail = dummy;
        while (!pq.isEmpty()) {
            ListNode n = pq.poll();
            tail.next = n;
            tail = n;
            if (n.next != null) pq.add(n.next);
        }
        return dummy.next;
    }
}`,
  "copy-list-with-random-pointer": `
class Solution {
    public RandomNode copyRandomList(RandomNode head) {
        Map<RandomNode, RandomNode> copy = new HashMap<>();
        for (RandomNode n = head; n != null; n = n.next) copy.put(n, new RandomNode(n.val));
        for (RandomNode n = head; n != null; n = n.next) {
            copy.get(n).next = copy.get(n.next);
            copy.get(n).random = copy.get(n.random);
        }
        return copy.get(head);
    }
}`,
  "flatten-a-multilevel-doubly-linked-list": `
class Solution {
    public MultilevelNode flatten(MultilevelNode head) {
        for (MultilevelNode n = head; n != null; n = n.next) {
            if (n.child == null) continue;
            MultilevelNode tail = n.child;
            while (tail.next != null) tail = tail.next;
            tail.next = n.next;
            if (n.next != null) n.next.prev = tail;
            n.next = n.child;
            n.child.prev = n;
            n.child = null;
        }
        return head;
    }
}`,
  "maximum-depth-of-binary-tree": `
class Solution {
    public int maxDepth(TreeNode root) {
        return root == null ? 0 : 1 + Math.max(maxDepth(root.left), maxDepth(root.right));
    }
}`,
  "invert-binary-tree": `
class Solution {
    public TreeNode invertTree(TreeNode root) {
        if (root == null) return null;
        TreeNode t = root.left;
        root.left = invertTree(root.right);
        root.right = invertTree(t);
        return root;
    }
}`,
  "lowest-common-ancestor-of-a-binary-tree": `
class Solution {
    public TreeNode lowestCommonAncestor(TreeNode root, TreeNode p, TreeNode q) {
        if (root == null || root == p || root == q) return root;
        TreeNode l = lowestCommonAncestor(root.left, p, q);
        TreeNode r = lowestCommonAncestor(root.right, p, q);
        return l != null && r != null ? root : l != null ? l : r;
    }
}`,
  "populating-next-right-pointers-in-each-node": `
class Solution {
    public TreeNode connect(TreeNode root) {
        Queue<TreeNode> q = new ArrayDeque<>();
        if (root != null) q.add(root);
        while (!q.isEmpty()) {
            TreeNode prev = null;
            for (int i = q.size(); i > 0; i--) {
                TreeNode node = q.poll();
                if (prev != null) prev.next = node;
                prev = node;
                if (node.left != null) q.add(node.left);
                if (node.right != null) q.add(node.right);
            }
        }
        return root;
    }
}`,
  "serialize-and-deserialize-binary-tree": `
class Solution {
    public String serializeBinaryTree(TreeNode root) {
        StringBuilder out = new StringBuilder();
        write(root, out);
        return out.toString();
    }

    public TreeNode deserializeBinaryTree(String data) {
        return read(new ArrayDeque<>(Arrays.asList(data.trim().split(" "))));
    }

    private void write(TreeNode n, StringBuilder out) {
        if (n == null) {
            out.append("# ");
            return;
        }
        out.append(n.val).append(' ');
        write(n.left, out);
        write(n.right, out);
    }

    private TreeNode read(Deque<String> toks) {
        String t = toks.poll();
        if (t == null || t.equals("#") || t.isEmpty()) return null;
        TreeNode n = new TreeNode(Integer.parseInt(t));
        n.left = read(toks);
        n.right = read(toks);
        return n;
    }
}`,
  "n-ary-tree-level-order-traversal": `
class Solution {
    public List<List<Integer>> naryLevelOrder(NaryNode root) {
        List<List<Integer>> out = new ArrayList<>();
        List<NaryNode> level = new ArrayList<>();
        if (root != null) level.add(root);
        while (!level.isEmpty()) {
            List<NaryNode> next = new ArrayList<>();
            List<Integer> vals = new ArrayList<>();
            for (NaryNode n : level) {
                vals.add(n.val);
                next.addAll(n.children);
            }
            out.add(vals);
            level = next;
        }
        return out;
    }
}`,
  "clone-graph": `
class Solution {
    public Node cloneGraph(Node node) {
        if (node == null) return null;
        Map<Node, Node> copy = new HashMap<>();
        copy.put(node, new Node(node.val));
        Deque<Node> todo = new ArrayDeque<>();
        todo.push(node);
        while (!todo.isEmpty()) {
            Node n = todo.pop();
            for (Node nb : n.neighbors) {
                if (!copy.containsKey(nb)) {
                    copy.put(nb, new Node(nb.val));
                    todo.push(nb);
                }
                copy.get(n).neighbors.add(copy.get(nb));
            }
        }
        return copy.get(node);
    }
}`,
  "employee-importance": `
class Solution {
    public int getImportance(Employee[] employees, int id) {
        Map<Integer, Employee> by = new HashMap<>();
        for (Employee e : employees) by.put(e.id, e);
        int total = 0;
        Deque<Integer> todo = new ArrayDeque<>();
        todo.push(id);
        while (!todo.isEmpty()) {
            Employee e = by.get(todo.pop());
            total += e.importance;
            for (int s : e.subordinates) todo.push(s);
        }
        return total;
    }
}`,
  "lru-cache": `
class LRUCache {
    private final int cap;
    private final LinkedHashMap<Integer, Integer> map = new LinkedHashMap<>();

    public LRUCache(int capacity) {
        cap = capacity;
    }

    public int get(int key) {
        Integer v = map.remove(key);
        if (v == null) return -1;
        map.put(key, v);
        return v;
    }

    public void put(int key, int value) {
        map.remove(key);
        map.put(key, value);
        if (map.size() > cap) map.remove(map.keySet().iterator().next());
    }
}`,
  "implement-trie-prefix-tree": `
class Trie {
    private static class Cell {
        Map<Character, Cell> next = new HashMap<>();
        boolean end;
    }

    private final Cell root = new Cell();

    public Trie() {}

    public void insert(String word) {
        Cell n = root;
        for (char c : word.toCharArray()) n = n.next.computeIfAbsent(c, x -> new Cell());
        n.end = true;
    }

    public boolean search(String word) {
        Cell n = walk(word);
        return n != null && n.end;
    }

    public boolean startsWith(String prefix) {
        return walk(prefix) != null;
    }

    private Cell walk(String s) {
        Cell n = root;
        for (int i = 0; i < s.length() && n != null; i++) n = n.next.get(s.charAt(i));
        return n;
    }
}`,
  "min-stack": `
class MinStack {
    private final Deque<int[]> st = new ArrayDeque<>();

    public MinStack() {}

    public void push(int val) {
        st.push(new int[] {val, st.isEmpty() ? val : Math.min(val, st.peek()[1])});
    }

    public void pop() {
        st.pop();
    }

    public int top() {
        return st.peek()[0];
    }

    public int getMin() {
        return st.peek()[1];
    }
}`,
  "binary-search-tree-iterator": `
class BSTIterator {
    private final Deque<TreeNode> st = new ArrayDeque<>();

    public BSTIterator(TreeNode root) {
        pushLeft(root);
    }

    public int next() {
        TreeNode n = st.pop();
        pushLeft(n.right);
        return n.val;
    }

    public boolean hasNext() {
        return !st.isEmpty();
    }

    private void pushLeft(TreeNode n) {
        for (; n != null; n = n.left) st.push(n);
    }
}`,
  "search-a-2d-matrix": `
class Solution {
    public boolean searchMatrix(int[][] matrix, int target) {
        int m = matrix.length, n = m > 0 ? matrix[0].length : 0;
        int lo = 0, hi = m * n - 1;
        while (lo <= hi) {
            int mid = (lo + hi) / 2, v = matrix[mid / n][mid % n];
            if (v == target) return true;
            if (v < target) lo = mid + 1;
            else hi = mid - 1;
        }
        return false;
    }
}`,
  "search-in-a-binary-search-tree": `
class Solution {
    public TreeNode searchInBst(TreeNode root, int val) {
        while (root != null && root.val != val) root = val < root.val ? root.left : root.right;
        return root;
    }
}`,
  permutations: `
class Solution {
    public List<List<Integer>> permute(int[] nums) {
        List<List<Integer>> out = new ArrayList<>();
        build(nums, new ArrayList<>(), new boolean[nums.length], out);
        return out;
    }

    private void build(int[] nums, List<Integer> cur, boolean[] used, List<List<Integer>> out) {
        if (cur.size() == nums.length) {
            out.add(new ArrayList<>(cur));
            return;
        }
        for (int i = 0; i < nums.length; i++) {
            if (used[i]) continue;
            used[i] = true;
            cur.add(nums[i]);
            build(nums, cur, used, out);
            cur.remove(cur.size() - 1);
            used[i] = false;
        }
    }
}`,
  "reverse-bits": `
class Solution {
    public long reverseBits(long n) {
        long r = 0;
        for (int i = 0; i < 32; i++) {
            r = (r << 1) | (n & 1);
            n >>= 1;
        }
        return r;
    }
}`,
  "successful-pairs-of-spells-and-potions": `
class Solution {
    public int[] successfulPairs(int[] spells, int[] potions, long success) {
        Arrays.sort(potions);
        int m = potions.length;
        int[] out = new int[spells.length];
        for (int i = 0; i < spells.length; i++) {
            int lo = 0, hi = m;
            while (lo < hi) {
                int mid = (lo + hi) >>> 1;
                if ((long) spells[i] * potions[mid] >= success) hi = mid;
                else lo = mid + 1;
            }
            out[i] = m - lo;
        }
        return out;
    }
}`,
  "best-position-for-a-service-centre": `
class Solution {
    public double getMinDistSum(double[][] positions) {
        double x = 0, y = 0;
        for (double[] p : positions) {
            x += p[0];
            y += p[1];
        }
        x /= positions.length;
        y /= positions.length;
        double best = total(positions, x, y);
        double step = 100;
        double[][] dirs = {{1, 0}, {-1, 0}, {0, 1}, {0, -1}};
        while (step > 1e-7) {
            boolean moved = false;
            for (double[] d : dirs) {
                double v = total(positions, x + d[0] * step, y + d[1] * step);
                if (v < best) {
                    best = v;
                    x += d[0] * step;
                    y += d[1] * step;
                    moved = true;
                    break;
                }
            }
            if (!moved) step /= 2;
        }
        return best;
    }

    private double total(double[][] positions, double x, double y) {
        double s = 0;
        for (double[] p : positions) s += Math.sqrt((p[0] - x) * (p[0] - x) + (p[1] - y) * (p[1] - y));
        return s;
    }
}`,
};
