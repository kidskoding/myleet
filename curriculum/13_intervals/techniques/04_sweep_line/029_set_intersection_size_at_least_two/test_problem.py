from solution import intersection_size_two


def test_intersection_size_two_chain():
    assert intersection_size_two([[1, 3], [3, 7], [8, 9]]) == 5


def test_intersection_size_two_nested():
    assert intersection_size_two([[1, 3], [1, 4], [2, 5], [3, 5]]) == 3


def test_intersection_size_two_single_interval():
    assert intersection_size_two([[1, 2]]) == 2


def test_large_separate_triples():
    groups = 1_000
    for spacing in range(10, 85):
        intervals = []
        for g in range(groups):
            x = spacing * g
            intervals += [[x, x + 5], [x + 4, x + 9], [x + 5, x + 6]]
        assert intersection_size_two(intervals) == 3 * groups
