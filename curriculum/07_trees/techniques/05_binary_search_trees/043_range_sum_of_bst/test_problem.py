import random

from binary_tree import build_tree_from_level_order
from solution import range_sum_bst
from tree_node import TreeNode


def test_range_sum_bst_normal():
    root = build_tree_from_level_order([10, 5, 15, 3, 7, None, 18])
    assert range_sum_bst(root, 7, 15) == 32


def test_range_sum_bst_deeper_tree():
    root = build_tree_from_level_order([10, 5, 15, 3, 7, 13, 18, 1, None, 6])
    assert range_sum_bst(root, 6, 10) == 23


def test_range_sum_bst_no_values_in_range():
    root = build_tree_from_level_order([10, 5, 15, 3, 7, None, 18])
    assert range_sum_bst(root, 8, 9) == 0


def test_large_many_narrow_ranges_in_balanced_bst():
    levels = 16
    n = 2**levels - 1
    nodes = [TreeNode(0) for _ in range(n + 1)]
    for i in range(1, n + 1):
        depth = i.bit_length() - 1
        nodes[i].val = (2 * (i - (1 << depth)) + 1) << (levels - 1 - depth)
        if 2 * i <= n:
            nodes[i].left = nodes[2 * i]
            nodes[i].right = nodes[2 * i + 1]
    rng = random.Random(43)
    for _ in range(8_000):
        low = rng.randint(1, n)
        high = min(n, low + rng.randint(0, 20))
        assert range_sum_bst(nodes[1], low, high) == (low + high) * (high - low + 1) // 2
