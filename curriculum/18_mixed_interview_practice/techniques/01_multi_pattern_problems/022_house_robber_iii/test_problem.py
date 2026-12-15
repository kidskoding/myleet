from collections import deque

from solution import TreeNode, rob


def build_tree(values: list[int | None]) -> TreeNode | None:
    if not values:
        return None
    root = TreeNode(values[0])
    queue = deque([root])
    index = 1
    while queue and index < len(values):
        node = queue.popleft()
        if index < len(values) and values[index] is not None:
            node.left = TreeNode(values[index])
            queue.append(node.left)
        index += 1
        if index < len(values) and values[index] is not None:
            node.right = TreeNode(values[index])
            queue.append(node.right)
        index += 1
    return root


def test_rob_skips_children():
    assert rob(build_tree([3, 2, 3, None, 3, None, 1])) == 7


def test_rob_takes_children_instead():
    assert rob(build_tree([3, 4, 5, 1, 3, None, 1])) == 9


def test_rob_single_node():
    assert rob(build_tree([4])) == 4


def test_large_alternating_fork_and_stem_levels():
    for value in (1, 10_000):
        root = TreeNode(value)
        level = [root]
        odd_level_nodes = 0
        for depth in range(1, 22):
            next_level = []
            for node in level:
                node.left = TreeNode(value)
                next_level.append(node.left)
                if depth % 2:
                    node.right = TreeNode(value)
                    next_level.append(node.right)
            level = next_level
            if depth % 2:
                odd_level_nodes += len(level)
        assert rob(root) == value * odd_level_nodes
