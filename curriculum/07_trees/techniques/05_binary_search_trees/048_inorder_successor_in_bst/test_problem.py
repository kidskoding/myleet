import random

from binary_tree import build_tree_from_level_order
from solution import inorder_successor
from tree_node import TreeNode


def test_inorder_successor_exists():
    root = build_tree_from_level_order([2, 1, 3])
    assert inorder_successor(root, root.left).val == 2


def test_inorder_successor_of_largest_is_none():
    root = build_tree_from_level_order([2, 1, 3])
    assert inorder_successor(root, root.right) is None


def test_inorder_successor_in_right_subtree():
    root = build_tree_from_level_order([5, 3, 6, 2, 4, None, None, 1])
    assert inorder_successor(root, root.left).val == 4
    assert inorder_successor(root, root.left.right).val == 5


def test_large_many_queries_in_balanced_bst():
    levels = 13
    n = 2**levels - 1
    nodes = [TreeNode(0) for _ in range(n + 1)]
    for i in range(1, n + 1):
        depth = i.bit_length() - 1
        nodes[i].val = (2 * (i - (1 << depth)) + 1) << (levels - 1 - depth)
        if 2 * i <= n:
            nodes[i].left = nodes[2 * i]
            nodes[i].right = nodes[2 * i + 1]
    by_value = {node.val: node for node in nodes[1:]}
    rng = random.Random(48)
    for _ in range(20_000):
        p = by_value[n - rng.randrange(n // 2)]
        successor = inorder_successor(nodes[1], p)
        if p.val == n:
            assert successor is None
        else:
            assert successor is not None and successor.val == p.val + 1
