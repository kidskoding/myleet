from solution import check_subarray_sum


def test_check_subarray_sum_true():
    assert check_subarray_sum([23, 2, 4, 6, 7], 6) is True


def test_check_subarray_sum_false():
    assert check_subarray_sum([23, 2, 6, 4, 7], 13) is False


def test_check_subarray_sum_zero_sum_pair():
    assert check_subarray_sum([23, 2, 6, 4, 7], 6) is True


def test_check_subarray_sum_single_element_is_too_short():
    assert check_subarray_sum([6], 6) is False


def test_check_subarray_sum_run_of_zeros():
    assert check_subarray_sum([5, 0, 0, 0], 3) is True


def test_large_no_sum_reaches_k():
    n = 100_000
    assert check_subarray_sum([1] * n, n + 1) is False


SPEED = {"expected": "O(n)", "growth": 1, "max_n": 100_000}


def speed_case(n: int):
    nums = [1] * n
    return lambda: check_subarray_sum(nums, n + 1)
