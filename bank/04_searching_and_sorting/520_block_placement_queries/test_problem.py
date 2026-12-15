from solution import get_results


def test_get_results_example_one():
    assert get_results([[1, 2], [2, 3, 3], [2, 3, 1], [2, 2, 2]]) == [False, True, True]


def test_get_results_example_two():
    assert get_results([[1, 7], [2, 7, 6], [1, 2], [2, 7, 5], [2, 7, 6]]) == [True, True, False]


def test_get_results_no_obstacles():
    assert get_results([[2, 5, 5], [2, 5, 6]]) == [True, False]


def test_get_results_tail_after_last_obstacle():
    assert get_results([[1, 1], [2, 10, 9], [2, 10, 10]]) == [True, False]


def test_get_results_obstacle_after_x_is_ignored():
    assert get_results([[1, 4], [2, 3, 3], [1, 2], [2, 3, 3], [2, 3, 2]]) == [True, False, True]


def test_large_evenly_spaced_obstacles():
    m = 20_000
    queries = [[1, 2 * i] for i in range(1, m + 1)]
    for _ in range(20_000):
        queries.append([2, 2 * m, 2])
        queries.append([2, 2 * m, 3])
    assert get_results(queries) == [True, False] * 20_000
