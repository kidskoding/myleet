from binary_tree import build_tree_from_level_order
from solution import flatten
from tree_helpers import preorder_traversal


def test_flatten_produces_right_leaning_list():
    root = build_tree_from_level_order([1, 2, 5, 3, 4, None, 6])
    flatten(root)

    assert preorder_traversal(root) == [1, 2, 3, 4, 5, 6]
    assert root.left is None


def test_flatten_empty():
    assert flatten(None) is None


def test_flatten_left_only_chain():
    root = build_tree_from_level_order([1, 2, None, 3])
    flatten(root)

    assert root.left is None and root.right.val == 2
    assert root.right.left is None and root.right.right.val == 3
    assert root.right.right.left is None and root.right.right.right is None
