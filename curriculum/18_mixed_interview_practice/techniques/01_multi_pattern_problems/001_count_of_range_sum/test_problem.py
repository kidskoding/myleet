from solution import count_range_sum


def test_count_range_sum_normal():
    assert count_range_sum([-2, 5, -1], -2, 2) == 3


def test_count_range_sum_single_zero():
    assert count_range_sum([0], 0, 0) == 1


def test_count_range_sum_extreme_values():
    assert count_range_sum([-2147483647, 0, -2147483647, 2147483647], -564, 3864) == 3


def test_large_counts_subarrays_by_length():
    n = 40_000
    lower, upper = 1_000, 3_000
    expected = sum(n - length + 1 for length in range(lower, upper + 1))
    assert count_range_sum([1] * n, lower, upper) == expected
