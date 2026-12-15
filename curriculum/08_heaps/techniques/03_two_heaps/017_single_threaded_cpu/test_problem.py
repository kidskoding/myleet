from solution import get_order


def test_get_order_normal():
    assert get_order([[1, 2], [2, 4], [3, 2], [4, 1]]) == [0, 2, 3, 1]


def test_get_order_all_same_arrival():
    assert get_order([[7, 10], [7, 12], [7, 5], [7, 4], [7, 2]]) == [4, 3, 2, 0, 1]


def test_large_queue_builds_up_behind_one_long_task():
    n = 25_000
    tasks = [[1, 10**9]] + [[i + 1, (n - i) // 2 + 1] for i in range(1, n)]
    expected = [0] + sorted(range(1, n), key=lambda i: (tasks[i][1], i))
    assert get_order(tasks) == expected
