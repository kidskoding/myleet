from solution import find_redundant_directed_connection


def test_find_redundant_directed_connection_cycle_only():
    assert find_redundant_directed_connection([[1, 2], [1, 3], [2, 3]]) == [2, 3]


def test_find_redundant_directed_connection_two_parents_in_cycle():
    assert find_redundant_directed_connection([[1, 2], [2, 3], [3, 4], [4, 1], [1, 5]]) == [4, 1]


def test_find_redundant_directed_connection_returns_last_candidate():
    assert find_redundant_directed_connection([[2, 1], [3, 1], [4, 2], [1, 4]]) == [2, 1]


def test_large_cycle_listed_first_with_wide_trees_after():
    for n in range(960, 1_001, 2):
        for k in (3, 7, 40, 150):
            edges = [[v, v % k + 1] for v in range(1, k + 1)] + [[i % k + 1, i] for i in range(k + 1, n + 1)]
            assert find_redundant_directed_connection(edges) == [k, 1]
