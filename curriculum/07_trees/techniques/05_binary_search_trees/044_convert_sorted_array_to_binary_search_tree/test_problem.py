from solution import convert_sorted_array_to_bst
from tree_helpers import inorder_traversal


def test_convert_sorted_array_to_bst_is_a_bst():
    assert inorder_traversal(convert_sorted_array_to_bst([-10, -3, 0, 5, 9])) == [
        -10,
        -3,
        0,
        5,
        9,
    ]


def test_convert_sorted_array_to_bst_empty():
    assert convert_sorted_array_to_bst([]) is None


def test_convert_sorted_array_to_bst_is_height_balanced():
    nums = list(range(15))
    root = convert_sorted_array_to_bst(nums)

    assert inorder_traversal(root) == nums
    level = [root]
    height = 0
    while level:
        height += 1
        level = [child for node in level for child in (node.left, node.right) if child]
    assert height == 4
