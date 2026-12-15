from solution import interval_intersection


def test_interval_intersection_empty_first_list():
    assert interval_intersection([], [[1, 5]]) == []


def test_interval_intersection_empty_second_list():
    assert interval_intersection([[1, 5]], []) == []


def test_interval_intersection_normal():
    first_list = [[0, 2], [5, 10], [13, 23], [24, 25]]
    second_list = [[1, 5], [8, 12], [15, 24], [25, 26]]
    expected = [[1, 2], [5, 5], [8, 10], [15, 23], [24, 24], [25, 25]]
    assert interval_intersection(first_list, second_list) == expected


def test_interval_intersection_no_overlap():
    assert interval_intersection([[1, 2]], [[3, 4]]) == []


def test_interval_intersection_one_contains_many():
    assert interval_intersection([[0, 100]], [[1, 2], [5, 5], [99, 101]]) == [[1, 2], [5, 5], [99, 100]]


def test_large_interleaved_lists():
    n = 1_000
    for step in range(4, 104):
        first_list = [[step * i, step * i + 2] for i in range(n)]
        second_list = [[step * i + 1, step * i + 3] for i in range(n)]
        expected = [[step * i + 1, step * i + 2] for i in range(n)]
        assert interval_intersection(first_list, second_list) == expected
