from solution import longest_subarray


def test_longest_subarray_one_zero():
    assert longest_subarray([1, 1, 0, 1]) == 3


def test_longest_subarray_multiple_zeros():
    assert longest_subarray([0, 1, 1, 1, 0, 1, 1, 0, 1]) == 5


def test_longest_subarray_all_ones_still_deletes_one():
    assert longest_subarray([1, 1, 1]) == 2


def test_longest_subarray_all_zeros():
    assert longest_subarray([0, 0, 0]) == 0


def test_large_two_zeros_in_long_runs():
    nums = [1] * 100_000
    nums[30_000] = 0
    nums[70_000] = 0
    assert longest_subarray(nums) == 69_999


SPEED = {"expected": "O(n)", "growth": 1, "max_n": 100_000}


def speed_case(n: int):
    nums = [1] * n
    nums[n // 3] = 0
    nums[2 * n // 3] = 0
    return lambda: longest_subarray(nums)
