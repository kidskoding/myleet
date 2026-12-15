from solution import min_interval


def test_min_interval_normal():
    assert min_interval([[1, 4], [2, 4], [3, 6], [4, 4]], [2, 3, 4, 5]) == [3, 3, 1, 4]


def test_min_interval_with_gap():
    intervals = [[2, 3], [2, 5], [1, 8], [20, 25]]
    assert min_interval(intervals, [2, 19, 5, 22]) == [2, -1, 4, 6]


def test_large_nested_intervals():
    n = 20_000
    center = 5_000_000
    intervals = [[center - k, center + k] for k in ((j * 7_919) % n for j in range(n))]
    span = 2 * n + 2_001
    offsets = [(j * 7_919) % span - (n + 1_000) for j in range(3 * n // 2)]
    queries = [center + d for d in offsets]
    expected = [2 * abs(d) + 1 if abs(d) < n else -1 for d in offsets]
    assert min_interval(intervals, queries) == expected
