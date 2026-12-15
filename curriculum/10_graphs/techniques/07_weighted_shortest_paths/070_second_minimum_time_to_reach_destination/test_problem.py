from solution import second_minimum_time


def test_second_minimum_time_normal_case():
    edges = [[1, 2], [1, 3], [1, 4], [3, 4], [4, 5]]

    assert second_minimum_time(5, edges, 3, 5) == 13


def test_second_minimum_time_two_nodes():
    assert second_minimum_time(2, [[1, 2]], 3, 2) == 11


def test_large_long_road():
    n, time, change = 40_000, 3, 5
    edges = [[i, i + 1] for i in range(1, n)]
    expected = 0
    for _ in range(n + 1):
        if expected // change % 2:
            expected = (expected // change + 1) * change
        expected += time
    assert second_minimum_time(n, edges, time, change) == expected
