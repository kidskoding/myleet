from binary_tree import build_tree_from_level_order
from solution import width_of_binary_tree
from tree_node import TreeNode


def test_width_of_binary_tree_with_gaps():
    root = build_tree_from_level_order([1, 3, 2, 5, 3, None, 9])
    assert width_of_binary_tree(root) == 4


def test_width_of_binary_tree_left_heavy():
    assert width_of_binary_tree(build_tree_from_level_order([1, 3, 2, 5])) == 2


def test_width_of_binary_tree_single_node():
    assert width_of_binary_tree(build_tree_from_level_order([1])) == 1


def test_large_width_of_two_deep_edges():
    depth = 30
    root = TreeNode(1)
    left = right = root
    for _ in range(depth):
        left.left = TreeNode(1)
        left = left.left
        right.right = TreeNode(1)
        right = right.right
    assert width_of_binary_tree(root) == 2**depth
