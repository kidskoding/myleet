// JavaScript answers to a spread of problems: every value shape the bridge carries (numbers,
// strings, nested lists, in-place edits, trees, linked lists with cycles, graphs, design
// classes and node identity). The foreign-language tests run them against the Python tests.

export const JS_SOLUTIONS: Record<string, string> = {
  "two-sum": `
function twoSum(nums, target) {
    const seen = new Map();
    for (let i = 0; i < nums.length; i++) {
        if (seen.has(target - nums[i])) return [seen.get(target - nums[i]), i];
        seen.set(nums[i], i);
    }
    return [];
}`,
  "rotate-image": `
function rotateImage(matrix) {
    const n = matrix.length;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) [matrix[i][j], matrix[j][i]] = [matrix[j][i], matrix[i][j]];
    for (const row of matrix) row.reverse();
}`,
  "remove-duplicates-from-sorted-array": `
function removeDuplicates(nums) {
    let k = 0;
    for (const x of nums) if (k === 0 || nums[k - 1] !== x) nums[k++] = x;
    return k;
}`,
  "median-of-two-sorted-arrays": `
function findMedianSortedArrays(a, b) {
    const m = [...a, ...b].sort((x, y) => x - y);
    const n = m.length;
    return n % 2 ? m[(n - 1) / 2] : (m[n / 2 - 1] + m[n / 2]) / 2;
}`,
  "valid-parentheses": `
const isValid = function (s) {
    const st = [];
    const pair = { ")": "(", "]": "[", "}": "{" };
    for (const c of s) {
        if (c in pair) { if (st.pop() !== pair[c]) return false; }
        else st.push(c);
    }
    return st.length === 0;
};`,
  "group-anagrams": `
function groupAnagrams(strs) {
    const g = new Map();
    for (const s of strs) {
        const k = [...s].sort().join("");
        if (!g.has(k)) g.set(k, []);
        g.get(k).push(s);
    }
    return [...g.values()];
}`,
  "number-of-islands": `
function numIslands(grid) {
    let count = 0;
    const m = grid.length, n = m ? grid[0].length : 0;
    const sink = (i, j) => {
        const stack = [[i, j]];
        while (stack.length) {
            const [r, c] = stack.pop();
            if (r < 0 || c < 0 || r >= m || c >= n || grid[r][c] !== "1") continue;
            grid[r][c] = "0";
            stack.push([r + 1, c], [r - 1, c], [r, c + 1], [r, c - 1]);
        }
    };
    for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) if (grid[i][j] === "1") { count++; sink(i, j); }
    return count;
}`,
  "reverse-linked-list": `
function reverseList(head) {
    let prev = null;
    while (head) [head.next, prev, head] = [prev, head, head.next];
    return prev;
}`,
  "linked-list-cycle": `
function hasCycle(head) {
    let slow = head, fast = head;
    while (fast && fast.next) {
        slow = slow.next;
        fast = fast.next.next;
        if (slow === fast) return true;
    }
    return false;
}`,
  "intersection-of-two-linked-lists": `
function getIntersectionNode(a, b) {
    let x = a, y = b;
    while (x !== y) { x = x ? x.next : b; y = y ? y.next : a; }
    return x;
}`,
  "reorder-list": `
function reorderList(head) {
    const nodes = [];
    for (let n = head; n; n = n.next) nodes.push(n);
    let i = 0, j = nodes.length - 1;
    while (i < j) {
        nodes[i].next = nodes[j];
        i++;
        if (i === j) break;
        nodes[j].next = nodes[i];
        j--;
    }
    if (nodes.length) nodes[i].next = null;
}`,
  "merge-k-sorted-lists": `
function mergeKLists(lists) {
    const vals = [];
    for (let l of lists) for (; l; l = l.next) vals.push(l.val);
    vals.sort((a, b) => a - b);
    const dummy = new ListNode();
    let t = dummy;
    for (const v of vals) t = t.next = new ListNode(v);
    return dummy.next;
}`,
  "copy-list-with-random-pointer": `
function copyRandomList(head) {
    const m = new Map([[null, null]]);
    for (let n = head; n; n = n.next) m.set(n, new RandomNode(n.val));
    for (let n = head; n; n = n.next) { m.get(n).next = m.get(n.next); m.get(n).random = m.get(n.random); }
    return m.get(head);
}`,
  "flatten-a-multilevel-doubly-linked-list": `
function flatten(head) {
    const go = (node) => {
        let last = node;
        while (node) {
            const next = node.next;
            if (node.child) {
                const tail = go(node.child);
                node.next = node.child; node.child.prev = node; node.child = null;
                tail.next = next; if (next) next.prev = tail;
                last = tail;
            } else last = node;
            node = next;
        }
        return last;
    };
    go(head);
    return head;
}`,
  "maximum-depth-of-binary-tree": `
const maxDepth = (root) => (root ? 1 + Math.max(maxDepth(root.left), maxDepth(root.right)) : 0);`,
  "invert-binary-tree": `
function invertTree(root) {
    if (root) [root.left, root.right] = [invertTree(root.right), invertTree(root.left)];
    return root;
}`,
  "lowest-common-ancestor-of-a-binary-tree": `
function lowestCommonAncestor(root, p, q) {
    if (!root || root === p || root === q) return root;
    const l = lowestCommonAncestor(root.left, p, q), r = lowestCommonAncestor(root.right, p, q);
    return l && r ? root : l || r;
}`,
  "populating-next-right-pointers-in-each-node": `
function connect(root) {
    let level = root ? [root] : [];
    while (level.length) {
        for (let i = 0; i < level.length; i++) level[i].next = level[i + 1] ?? null;
        level = level.flatMap((n) => [n.left, n.right].filter(Boolean));
    }
    return root;
}`,
  "serialize-and-deserialize-binary-tree": `
function serializeBinaryTree(root) {
    const out = [];
    const go = (n) => { if (!n) { out.push("#"); return; } out.push(n.val); go(n.left); go(n.right); };
    go(root);
    return out.join(",");
}
function deserializeBinaryTree(data) {
    const t = data.split(",");
    let i = 0;
    const go = () => { const v = t[i++]; if (v === "#") return null; const n = new TreeNode(Number(v)); n.left = go(); n.right = go(); return n; };
    return go();
}`,
  "n-ary-tree-level-order-traversal": `
function naryLevelOrder(root) {
    const out = [];
    let level = root ? [root] : [];
    while (level.length) { out.push(level.map((n) => n.val)); level = level.flatMap((n) => n.children); }
    return out;
}`,
  "clone-graph": `
function cloneGraph(node) {
    const m = new Map();
    const go = (n) => {
        if (!n) return null;
        if (m.has(n)) return m.get(n);
        const c = new Node(n.val);
        m.set(n, c);
        c.neighbors = n.neighbors.map(go);
        return c;
    };
    return go(node);
}`,
  "employee-importance": `
function getImportance(employees, id) {
    const by = new Map(employees.map((e) => [e.id, e]));
    const go = (i) => by.get(i).importance + by.get(i).subordinates.reduce((s, j) => s + go(j), 0);
    return go(id);
}`,
  "lru-cache": `
class LRUCache {
    constructor(capacity) { this.cap = capacity; this.m = new Map(); }
    get(key) {
        if (!this.m.has(key)) return -1;
        const v = this.m.get(key); this.m.delete(key); this.m.set(key, v); return v;
    }
    put(key, value) {
        this.m.delete(key); this.m.set(key, value);
        if (this.m.size > this.cap) this.m.delete(this.m.keys().next().value);
    }
}`,
  "implement-trie-prefix-tree": `
class Trie {
    constructor() { this.root = {}; }
    insert(word) { let n = this.root; for (const c of word) n = n[c] ??= {}; n.end = true; }
    find(s) { let n = this.root; for (const c of s) { n = n[c]; if (!n) return null; } return n; }
    search(word) { return !!this.find(word)?.end; }
    startsWith(prefix) { return this.find(prefix) !== null; }
}`,
  "min-stack": `
class MinStack {
    constructor() { this.s = []; }
    push(val) { this.s.push([val, Math.min(val, this.s.length ? this.s.at(-1)[1] : val)]); }
    pop() { this.s.pop(); }
    top() { return this.s.at(-1)[0]; }
    getMin() { return this.s.at(-1)[1]; }
}`,
  "binary-search-tree-iterator": `
class BSTIterator {
    constructor(root) { this.st = []; this.push(root); }
    push(n) { for (; n; n = n.left) this.st.push(n); }
    next() { const n = this.st.pop(); this.push(n.right); return n.val; }
    hasNext() { return this.st.length > 0; }
}`,
  // Their large tests call the code thousands of times with one big grid or tree.
  "search-a-2d-matrix": `
function searchMatrix(matrix, target) {
    const m = matrix.length, n = m ? matrix[0].length : 0;
    let lo = 0, hi = m * n - 1;
    while (lo <= hi) {
        const mid = (lo + hi) >> 1, v = matrix[Math.floor(mid / n)][mid % n];
        if (v === target) return true;
        if (v < target) lo = mid + 1;
        else hi = mid - 1;
    }
    return false;
}`,
  "search-in-a-binary-search-tree": `
function searchInBst(root, val) {
    while (root && root.val !== val) root = val < root.val ? root.left : root.right;
    return root;
}`,
  "permutations": `
function permute(nums) {
    if (nums.length <= 1) return [nums.slice()];
    return nums.flatMap((x, i) => permute([...nums.slice(0, i), ...nums.slice(i + 1)]).map((p) => [x, ...p]));
}`,
};

export const TS_SOLUTIONS: Record<string, string> = {
  "two-sum": `
function twoSum(nums: number[], target: number): number[] {
    const seen = new Map<number, number>();
    for (let i = 0; i < nums.length; i++) {
        const j = seen.get(target - nums[i]!);
        if (j !== undefined) return [j, i];
        seen.set(nums[i]!, i);
    }
    return [];
}`,
  "reverse-linked-list": `
function reverseList(head: ListNode | null): ListNode | null {
    let prev: ListNode | null = null;
    while (head) {
        const next: ListNode | null = head.next;
        head.next = prev;
        prev = head;
        head = next;
    }
    return prev;
}`,
  "lru-cache": `
class LRUCache {
    private m = new Map<number, number>();
    constructor(private capacity: number) {}
    get(key: number): number {
        const v = this.m.get(key);
        if (v === undefined) return -1;
        this.m.delete(key);
        this.m.set(key, v);
        return v;
    }
    put(key: number, value: number): void {
        this.m.delete(key);
        this.m.set(key, value);
        if (this.m.size > this.capacity) this.m.delete(this.m.keys().next().value!);
    }
}`,
};
