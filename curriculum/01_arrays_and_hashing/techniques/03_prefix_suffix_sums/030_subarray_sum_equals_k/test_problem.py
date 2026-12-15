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
    n = 100_000
    assert subarray_sum([0] * n, 0) == n * (n + 1) // 2
