// C++ answers to the same spread of problems as the JavaScript fixtures, written the way a
// LeetCode C++ solver would. The foreign-language tests compile them and run the Python tests.

export const CPP_SOLUTIONS: Record<string, string> = {
  "two-sum": `
class Solution {
public:
    vector<int> twoSum(vector<int>& nums, int target) {
        unordered_map<int, int> seen;
        for (int i = 0; i < (int)nums.size(); i++) {
            auto it = seen.find(target - nums[i]);
            if (it != seen.end()) return {it->second, i};
            seen[nums[i]] = i;
        }
        return {};
    }
};`,
  "rotate-image": `
class Solution {
public:
    void rotateImage(vector<vector<int>>& matrix) {
        int n = matrix.size();
        for (int i = 0; i < n; i++)
            for (int j = i + 1; j < n; j++) swap(matrix[i][j], matrix[j][i]);
        for (auto& row : matrix) reverse(row.begin(), row.end());
    }
};`,
  "remove-duplicates-from-sorted-array": `
class Solution {
public:
    int removeDuplicates(vector<int>& nums) {
        int k = 0;
        for (int x : nums)
            if (k == 0 || nums[k - 1] != x) nums[k++] = x;
        return k;
    }
};`,
  "median-of-two-sorted-arrays": `
class Solution {
public:
    double findMedianSortedArrays(vector<int>& a, vector<int>& b) {
        vector<int> m(a);
        m.insert(m.end(), b.begin(), b.end());
        sort(m.begin(), m.end());
        int n = m.size();
        return n % 2 ? m[n / 2] : (m[n / 2 - 1] + m[n / 2]) / 2.0;
    }
};`,
  "valid-parentheses": `
class Solution {
public:
    bool isValid(string s) {
        stack<char> st;
        for (char c : s) {
            if (c == '(' || c == '[' || c == '{') st.push(c);
            else {
                if (st.empty()) return false;
                char o = st.top();
                st.pop();
                if ((c == ')' && o != '(') || (c == ']' && o != '[') || (c == '}' && o != '{')) return false;
            }
        }
        return st.empty();
    }
};`,
  "group-anagrams": `
class Solution {
public:
    vector<vector<string>> groupAnagrams(vector<string>& strs) {
        unordered_map<string, vector<string>> groups;
        vector<string> order;
        for (auto& s : strs) {
            string k = s;
            sort(k.begin(), k.end());
            if (!groups.count(k)) order.push_back(k);
            groups[k].push_back(s);
        }
        vector<vector<string>> out;
        for (auto& k : order) out.push_back(groups[k]);
        return out;
    }
};`,
  "number-of-islands": `
class Solution {
public:
    int numIslands(vector<vector<char>>& grid) {
        int count = 0;
        for (int r = 0; r < (int)grid.size(); r++)
            for (int c = 0; c < (int)grid[r].size(); c++)
                if (grid[r][c] == '1') {
                    count++;
                    sink(grid, r, c);
                }
        return count;
    }

private:
    void sink(vector<vector<char>>& g, int r, int c) {
        vector<pair<int, int>> todo{{r, c}};
        g[r][c] = '0';
        while (!todo.empty()) {
            auto [y, x] = todo.back();
            todo.pop_back();
            int dy[] = {1, -1, 0, 0}, dx[] = {0, 0, 1, -1};
            for (int d = 0; d < 4; d++) {
                int ny = y + dy[d], nx = x + dx[d];
                if (ny >= 0 && nx >= 0 && ny < (int)g.size() && nx < (int)g[ny].size() && g[ny][nx] == '1') {
                    g[ny][nx] = '0';
                    todo.push_back({ny, nx});
                }
            }
        }
    }
};`,
  "reverse-linked-list": `
class Solution {
public:
    ListNode* reverseList(ListNode* head) {
        ListNode* prev = nullptr;
        while (head) {
            ListNode* next = head->next;
            head->next = prev;
            prev = head;
            head = next;
        }
        return prev;
    }
};`,
  "linked-list-cycle": `
class Solution {
public:
    bool hasCycle(ListNode* head) {
        ListNode *slow = head, *fast = head;
        while (fast && fast->next) {
            slow = slow->next;
            fast = fast->next->next;
            if (slow == fast) return true;
        }
        return false;
    }
};`,
  "intersection-of-two-linked-lists": `
class Solution {
public:
    ListNode* getIntersectionNode(ListNode* headA, ListNode* headB) {
        ListNode *a = headA, *b = headB;
        while (a != b) {
            a = a ? a->next : headB;
            b = b ? b->next : headA;
        }
        return a;
    }
};`,
  "reorder-list": `
class Solution {
public:
    void reorderList(ListNode* head) {
        vector<ListNode*> nodes;
        for (ListNode* n = head; n; n = n->next) nodes.push_back(n);
        int i = 0, j = (int)nodes.size() - 1;
        while (i < j) {
            nodes[i]->next = nodes[j];
            i++;
            if (i == j) break;
            nodes[j]->next = nodes[i];
            j--;
        }
        if (!nodes.empty()) nodes[i]->next = nullptr;
    }
};`,
  "merge-k-sorted-lists": `
class Solution {
public:
    ListNode* mergeKLists(vector<ListNode*>& lists) {
        auto cmp = [](ListNode* a, ListNode* b) { return a->val > b->val; };
        priority_queue<ListNode*, vector<ListNode*>, decltype(cmp)> pq(cmp);
        for (auto* l : lists)
            if (l) pq.push(l);
        ListNode dummy;
        ListNode* tail = &dummy;
        while (!pq.empty()) {
            ListNode* n = pq.top();
            pq.pop();
            tail->next = n;
            tail = n;
            if (n->next) pq.push(n->next);
        }
        return dummy.next;
    }
};`,
  "copy-list-with-random-pointer": `
class Solution {
public:
    RandomNode* copyRandomList(RandomNode* head) {
        unordered_map<RandomNode*, RandomNode*> copy;
        for (auto* n = head; n; n = n->next) copy[n] = new RandomNode(n->val);
        for (auto* n = head; n; n = n->next) {
            copy[n]->next = n->next ? copy[n->next] : nullptr;
            copy[n]->random = n->random ? copy[n->random] : nullptr;
        }
        return head ? copy[head] : nullptr;
    }
};`,
  "flatten-a-multilevel-doubly-linked-list": `
class Solution {
public:
    MultilevelNode* flatten(MultilevelNode* head) {
        for (auto* n = head; n; n = n->next) {
            if (!n->child) continue;
            auto* tail = n->child;
            while (tail->next) tail = tail->next;
            tail->next = n->next;
            if (n->next) n->next->prev = tail;
            n->next = n->child;
            n->child->prev = n;
            n->child = nullptr;
        }
        return head;
    }
};`,
  "maximum-depth-of-binary-tree": `
class Solution {
public:
    int maxDepth(TreeNode* root) {
        return root ? 1 + max(maxDepth(root->left), maxDepth(root->right)) : 0;
    }
};`,
  "invert-binary-tree": `
class Solution {
public:
    TreeNode* invertTree(TreeNode* root) {
        if (!root) return nullptr;
        swap(root->left, root->right);
        invertTree(root->left);
        invertTree(root->right);
        return root;
    }
};`,
  "lowest-common-ancestor-of-a-binary-tree": `
class Solution {
public:
    TreeNode* lowestCommonAncestor(TreeNode* root, TreeNode* p, TreeNode* q) {
        if (!root || root == p || root == q) return root;
        TreeNode* l = lowestCommonAncestor(root->left, p, q);
        TreeNode* r = lowestCommonAncestor(root->right, p, q);
        return l && r ? root : l ? l : r;
    }
};`,
  "populating-next-right-pointers-in-each-node": `
class Solution {
public:
    TreeNode* connect(TreeNode* root) {
        queue<TreeNode*> q;
        if (root) q.push(root);
        while (!q.empty()) {
            int n = q.size();
            TreeNode* prev = nullptr;
            for (int i = 0; i < n; i++) {
                TreeNode* node = q.front();
                q.pop();
                if (prev) prev->next = node;
                prev = node;
                if (node->left) q.push(node->left);
                if (node->right) q.push(node->right);
            }
        }
        return root;
    }
};`,
  "serialize-and-deserialize-binary-tree": `
class Solution {
public:
    string serializeBinaryTree(TreeNode* root) {
        string out;
        write(root, out);
        return out;
    }

    TreeNode* deserializeBinaryTree(string data) {
        stringstream ss(data);
        return read(ss);
    }

private:
    void write(TreeNode* n, string& out) {
        if (!n) {
            out += "# ";
            return;
        }
        out += to_string(n->val) + " ";
        write(n->left, out);
        write(n->right, out);
    }

    TreeNode* read(stringstream& ss) {
        string tok;
        if (!(ss >> tok) || tok == "#") return nullptr;
        TreeNode* n = new TreeNode(stoi(tok));
        n->left = read(ss);
        n->right = read(ss);
        return n;
    }
};`,
  "n-ary-tree-level-order-traversal": `
class Solution {
public:
    vector<vector<int>> naryLevelOrder(NaryNode* root) {
        vector<vector<int>> out;
        vector<NaryNode*> level;
        if (root) level.push_back(root);
        while (!level.empty()) {
            vector<NaryNode*> next;
            out.emplace_back();
            for (auto* n : level) {
                out.back().push_back(n->val);
                for (auto* c : n->children) next.push_back(c);
            }
            level = next;
        }
        return out;
    }
};`,
  "clone-graph": `
class Solution {
public:
    Node* cloneGraph(Node* node) {
        if (!node) return nullptr;
        unordered_map<Node*, Node*> copy;
        copy[node] = new Node(node->val);
        vector<Node*> todo{node};
        while (!todo.empty()) {
            Node* n = todo.back();
            todo.pop_back();
            for (Node* nb : n->neighbors) {
                if (!copy.count(nb)) {
                    copy[nb] = new Node(nb->val);
                    todo.push_back(nb);
                }
                copy[n]->neighbors.push_back(copy[nb]);
            }
        }
        return copy[node];
    }
};`,
  "employee-importance": `
class Solution {
public:
    int getImportance(vector<Employee*>& employees, int id) {
        unordered_map<int, Employee*> by;
        for (auto* e : employees) by[e->id] = e;
        int total = 0;
        vector<int> todo{id};
        while (!todo.empty()) {
            Employee* e = by[todo.back()];
            todo.pop_back();
            total += e->importance;
            for (int s : e->subordinates) todo.push_back(s);
        }
        return total;
    }
};`,
  "lru-cache": `
class LRUCache {
public:
    LRUCache(int capacity) : cap(capacity) {}

    int get(int key) {
        auto it = pos.find(key);
        if (it == pos.end()) return -1;
        order.splice(order.begin(), order, it->second);
        return it->second->second;
    }

    void put(int key, int value) {
        auto it = pos.find(key);
        if (it != pos.end()) {
            it->second->second = value;
            order.splice(order.begin(), order, it->second);
            return;
        }
        order.push_front({key, value});
        pos[key] = order.begin();
        if ((int)order.size() > cap) {
            pos.erase(order.back().first);
            order.pop_back();
        }
    }

private:
    int cap;
    list<pair<int, int>> order;
    unordered_map<int, list<pair<int, int>>::iterator> pos;
};`,
  "implement-trie-prefix-tree": `
class Trie {
public:
    Trie() : nodes(1) {}

    void insert(string word) {
        int n = 0;
        for (char c : word) {
            if (!nodes[n].next.count(c)) {
                nodes[n].next[c] = nodes.size();
                nodes.emplace_back();
            }
            n = nodes[n].next[c];
        }
        nodes[n].end = true;
    }

    bool search(string word) {
        int n = walk(word);
        return n >= 0 && nodes[n].end;
    }

    bool startsWith(string prefix) {
        return walk(prefix) >= 0;
    }

private:
    struct Cell {
        map<char, int> next;
        bool end = false;
    };
    vector<Cell> nodes;

    int walk(const string& s) {
        int n = 0;
        for (char c : s) {
            auto it = nodes[n].next.find(c);
            if (it == nodes[n].next.end()) return -1;
            n = it->second;
        }
        return n;
    }
};`,
  "min-stack": `
class MinStack {
public:
    MinStack() {}

    void push(int val) {
        st.push_back({val, st.empty() ? val : min(val, st.back().second)});
    }

    void pop() {
        st.pop_back();
    }

    int top() {
        return st.back().first;
    }

    int getMin() {
        return st.back().second;
    }

private:
    vector<pair<int, int>> st;
};`,
  "binary-search-tree-iterator": `
class BSTIterator {
public:
    BSTIterator(TreeNode* root) {
        pushLeft(root);
    }

    int next() {
        TreeNode* n = st.back();
        st.pop_back();
        pushLeft(n->right);
        return n->val;
    }

    bool hasNext() {
        return !st.empty();
    }

private:
    vector<TreeNode*> st;

    void pushLeft(TreeNode* n) {
        for (; n; n = n->left) st.push_back(n);
    }
};`,
  "search-a-2d-matrix": `
class Solution {
public:
    bool searchMatrix(vector<vector<int>>& matrix, int target) {
        int m = matrix.size(), n = m ? matrix[0].size() : 0;
        int lo = 0, hi = m * n - 1;
        while (lo <= hi) {
            int mid = (lo + hi) / 2, v = matrix[mid / n][mid % n];
            if (v == target) return true;
            if (v < target) lo = mid + 1;
            else hi = mid - 1;
        }
        return false;
    }
};`,
  "search-in-a-binary-search-tree": `
class Solution {
public:
    TreeNode* searchInBst(TreeNode* root, int val) {
        while (root && root->val != val) root = val < root->val ? root->left : root->right;
        return root;
    }
};`,
  permutations: `
class Solution {
public:
    vector<vector<int>> permute(vector<int>& nums) {
        vector<vector<int>> out;
        sort(nums.begin(), nums.end());
        do out.push_back(nums);
        while (next_permutation(nums.begin(), nums.end()));
        return out;
    }
};`,
};
