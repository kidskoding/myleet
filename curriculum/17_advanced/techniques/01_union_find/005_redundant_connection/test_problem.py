from solution import find_redundant_connection


def test_find_redundant_connection_triangle():
    assert find_redundant_connection([[1, 2], [1, 3], [2, 3]]) == [2, 3]


def test_find_redundant_connection_later_edge():
    edges = [[1, 2], [2, 3], [3, 4], [1, 4], [1, 5]]
    assert find_redundant_connection(edges) == [1, 4]


def test_large_cycle_closed_midway():
    for n in range(950, 1_001):
        k = n // 4 + n % 5
        tree = [[i // 2, i] for i in range(2, n + 1) if i not in (2 * k, 2 * k + 1)]
        edges = [[k, 2 * k], [k, 2 * k + 1]] + tree[: n // 2] + [[2 * k, 2 * k + 1]] + tree[n // 2 :]
        assert len(edges) == n
        assert find_redundant_connection(edges) == [2 * k, 2 * k + 1]
