import random

from binary_tree import build_tree_from_level_order
from solution import lowest_common_ancestor_bst
from tree_node import TreeNode


def test_lowest_common_ancestor_bst_split():
    root = build_tree_from_level_order([6, 2, 8, 0, 4, 7, 9, None, None, 3, 5])
    assert lowest_common_ancestor_bst(root, root.left, root.right).val == 6


def test_lowest_common_ancestor_bst_ancestor_is_node():
    root = build_tree_from_level_order([6, 2, 8, 0, 4, 7, 9, None, None, 3, 5])
    assert lowest_common_ancestor_bst(root, root.left, root.left.right).val == 2


def test_lowest_common_ancestor_bst_same_node():
    root = build_tree_from_level_order([2, 1])
    assert lowest_common_ancestor_bst(root, root.left, root.left) is root.left


def test_large_many_queries_in_balanced_bst():
    levels = 16
    n = 2**levels - 1
    nodes = [TreeNode(0) for _ in range(n + 1)]
    for i in range(1, n + 1):
        depth = i.bit_length() - 1
        nodes[i].val = (2 * (i - (1 << depth)) + 1) << (levels - 1 - depth)
        if 2 * i <= n:
            nodes[i].left = nodes[2 * i]
            nodes[i].right = nodes[2 * i + 1]
    rng = random.Random(42)
    for _ in range(8_000):
        i = rng.randint(1, n)
        j = rng.randint(1, n - 1)
        j += j >= i
        a, b = i, j
        while a != b:
            if a > b:
                a //= 2
            else:
                b //= 2
        assert lowest_common_ancestor_bst(nodes[1], nodes[i], nodes[j]) is nodes[a]
