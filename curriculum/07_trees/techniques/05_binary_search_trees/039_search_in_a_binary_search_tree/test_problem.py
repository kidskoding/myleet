import random

from binary_tree import build_tree_from_level_order
from solution import search_in_bst
from tree_helpers import preorder_traversal
from tree_node import TreeNode


def test_search_in_bst_found():
    root = build_tree_from_level_order([4, 2, 7, 1, 3])
    assert preorder_traversal(search_in_bst(root, 2)) == [2, 1, 3]


def test_search_in_bst_missing():
    root = build_tree_from_level_order([4, 2, 7, 1, 3])
    assert search_in_bst(root, 5) is None


def test_search_in_bst_single_node():
    root = TreeNode(5)
    assert search_in_bst(root, 5) is root
    assert search_in_bst(root, 4) is None


def test_large_many_searches_in_balanced_bst():
    levels = 12
    n = 2**levels - 1
    nodes = [TreeNode(0) for _ in range(n + 1)]
    for i in range(1, n + 1):
        depth = i.bit_length() - 1
        nodes[i].val = 2 * ((2 * (i - (1 << depth)) + 1) << (levels - 1 - depth))
        if 2 * i <= n:
            nodes[i].left = nodes[2 * i]
            nodes[i].right = nodes[2 * i + 1]
    root = nodes[1]
    rng = random.Random(39)
    found = 0
    for _ in range(32_000):
        target = rng.randint(1, 2 * n + 1)
        node = search_in_bst(root, target)
        if target % 2 == 0 and 2 <= target <= 2 * n:
            assert node is not None and node.val == target
            found += 1
        else:
            assert node is None
    assert found > 14_000
