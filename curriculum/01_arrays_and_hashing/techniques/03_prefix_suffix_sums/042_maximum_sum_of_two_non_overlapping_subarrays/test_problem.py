from solution import max_sum_two_no_overlap


def test_max_sum_two_no_overlap_normal():
    assert max_sum_two_no_overlap([0, 6, 5, 2, 2, 5, 1, 9, 4], 1, 2) == 20


def test_max_sum_two_no_overlap_longer_windows():
    assert max_sum_two_no_overlap([3, 8, 1, 3, 2, 1, 8, 9, 0], 3, 2) == 29


def test_max_sum_two_no_overlap_wide_windows():
    assert max_sum_two_no_overlap([2, 1, 5, 6, 0, 9, 5, 0, 3, 8], 4, 3) == 31


def test_large_one_block_fits_both_windows():
    n = 1_000
    for t in range(200):
        first_len, second_len = 20 + (37 * t) % 200, 20 + (53 * t) % 200
        nums = [(i * 7919 + t) % 1000 for i in range(n)]
        start = (97 * t) % (n - first_len - second_len + 1)
        nums[start : start + first_len + second_len] = [1000] * (first_len + second_len)
        assert max_sum_two_no_overlap(nums, first_len, second_len) == 1000 * (first_len + second_len)


SPEED = {"expected": "O(n)", "growth": 1, "max_n": 1_000}


def speed_case(n: int):
    nums = [(i * 7919) % 1001 for i in range(n)]
    return lambda: max_sum_two_no_overlap(nums, 3, 5)
