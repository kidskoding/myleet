from solution import subarray_sum


def test_subarray_sum_normal():
    assert subarray_sum([1, 1, 1], 2) == 2


def test_subarray_sum_negative_numbers():
    assert subarray_sum([1, -1, 0], 0) == 3


def test_subarray_sum_no_match():
    assert subarray_sum([1, 2, 3], 100) == 0


def test_subarray_sum_single_element():
    assert subarray_sum([5], 5) == 1


def test_large_every_subarray_of_zeros_counts():
    n = 20_000
    assert subarray_sum([0] * n, 0) == n * (n + 1) // 2
    zeros, ones = n // 2 + 1, n // 2
    assert subarray_sum([1, -1] * (n // 2), 0) == zeros * (zeros - 1) // 2 + ones * (ones - 1) // 2


SPEED = {"expected": "O(n)", "growth": 1, "max_n": 20_000}


def speed_case(n: int):
    nums = [i % 3 - 1 for i in range(n)]
    return lambda: subarray_sum(nums, 0)
