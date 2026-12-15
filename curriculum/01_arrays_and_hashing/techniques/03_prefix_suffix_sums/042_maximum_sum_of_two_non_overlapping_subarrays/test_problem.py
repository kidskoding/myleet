from solution import max_sum_two_no_overlap


def test_max_sum_two_no_overlap_normal():
    assert max_sum_two_no_overlap([0, 6, 5, 2, 2, 5, 1, 9, 4], 1, 2) == 20


def test_max_sum_two_no_overlap_longer_windows():
    assert max_sum_two_no_overlap([3, 8, 1, 3, 2, 1, 8, 9, 0], 3, 2) == 29


def test_max_sum_two_no_overlap_wide_windows():
    assert max_sum_two_no_overlap([2, 1, 5, 6, 0, 9, 5, 0, 3, 8], 4, 3) == 31


def test_large_one_block_fits_both_windows():
    n, first_len, second_len = 10_000, 100, 200
    nums = [(i * 7919) % 1000 for i in range(n)]
    start = 6_000
    nums[start : start + first_len + second_len] = [1000] * (first_len + second_len)
    assert max_sum_two_no_overlap(nums, first_len, second_len) == 1000 * (first_len + second_len)
