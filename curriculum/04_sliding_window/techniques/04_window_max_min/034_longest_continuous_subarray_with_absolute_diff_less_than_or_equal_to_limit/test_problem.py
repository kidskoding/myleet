from solution import longest_subarray_within_limit


def test_longest_subarray_small_limit():
    assert longest_subarray_within_limit([8, 2, 4, 7], 4) == 2


def test_longest_subarray_normal():
    assert longest_subarray_within_limit([10, 1, 2, 4, 7, 2], 5) == 4


def test_longest_subarray_zero_limit():
    assert longest_subarray_within_limit([4, 2, 2, 2, 4, 4, 2, 2], 0) == 3


def test_longest_subarray_within_limit_small_limit():
    assert longest_subarray_within_limit([8, 2, 4, 7], 4) == 2


def test_longest_subarray_within_limit_normal():
    assert longest_subarray_within_limit([10, 1, 2, 4, 7, 2], 5) == 4


def test_longest_subarray_within_limit_zero_limit():
    assert longest_subarray_within_limit([4, 2, 2, 2, 4, 4, 2, 2], 0) == 3


def test_longest_subarray_within_limit_single_element():
    assert longest_subarray_within_limit([1], 0) == 1


def test_large_three_bands_that_cannot_join():
    nums = [6, 1] * 15_000 + [9, 4] * 20_000 + [12, 7] * 15_000
    assert longest_subarray_within_limit(nums, 5) == 40_000


SPEED = {"expected": "O(n)", "growth": 1, "max_n": 100_000}


def speed_case(n: int):
    half = n // 2
    nums = [1 + i % 3 for i in range(half)] + [7 + i % 3 for i in range(n - half)]
    return lambda: longest_subarray_within_limit(nums, 2)
