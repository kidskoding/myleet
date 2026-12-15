from solution import min_sum_square_diff


def test_min_sum_square_diff_example_one():
    assert min_sum_square_diff([1, 2, 3, 4], [2, 10, 20, 19], 0, 0) == 579


def test_min_sum_square_diff_example_two():
    assert min_sum_square_diff([1, 4, 10, 12], [5, 8, 6, 9], 1, 1) == 43


def test_min_sum_square_diff_zero_ops():
    assert min_sum_square_diff([1, 2], [3, 5], 0, 0) == 13


def test_min_sum_square_diff_enough_ops_to_zero():
    assert min_sum_square_diff([1, 2, 3], [4, 5, 6], 100, 100) == 0


def test_min_sum_square_diff_single():
    assert min_sum_square_diff([10], [1], 3, 2) == 16


def test_large_huge_budget_spread_evenly():
    n = 100_000
    nums1 = [100_000, 0] * (n // 2)
    nums2 = [0, 100_000] * (n // 2)
    assert min_sum_square_diff(nums1, nums2, 10**9, 10**9) == n * 80_000**2
