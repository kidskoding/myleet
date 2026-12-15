from solution import min_groups


def test_min_groups_overlapping():
    assert min_groups([[5, 10], [6, 8], [1, 5], [2, 3], [1, 10]]) == 3


def test_min_groups_disjoint():
    assert min_groups([[1, 3], [5, 6], [8, 10], [11, 13]]) == 1


def test_min_groups_touching_endpoints_conflict():
    assert min_groups([[1, 2], [2, 3]]) == 2


def test_large_long_overlapping_intervals():
    n = 60_000
    length = 40_000
    intervals = [[i + 1, i + length] for i in ((j * 7_919) % n for j in range(n))]
    assert min_groups(intervals) == length
