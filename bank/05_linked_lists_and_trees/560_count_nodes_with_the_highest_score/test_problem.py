from solution import count_highest_score_nodes


def test_count_highest_score_nodes_example_one():
    assert count_highest_score_nodes([-1, 2, 0, 2, 0]) == 3


def test_count_highest_score_nodes_example_two():
    assert count_highest_score_nodes([-1, 2, 0]) == 2


def test_count_highest_score_nodes_two_nodes():
    assert count_highest_score_nodes([-1, 0]) == 2


def test_count_highest_score_nodes_chain():
    assert count_highest_score_nodes([-1, 0, 1, 2]) == 2


def test_count_highest_score_nodes_perfect_tree_root_wins():
    assert count_highest_score_nodes([-1, 0, 0, 1, 1, 2, 2]) == 1


def test_large_perfect_binary_trees():
    for height in (16, 15):
        n = 2**height - 1
        parents = [-1] + [(i - 1) // 2 for i in range(1, n)]
        scores = []
        for depth in range(height):
            subtree = 2 ** (height - depth) - 1
            child = (subtree - 1) // 2
            scores.append((max(1, child) ** 2 * max(1, n - subtree), 2**depth))
        best = max(score for score, _ in scores)
        assert count_highest_score_nodes(parents) == sum(c for score, c in scores if score == best)
