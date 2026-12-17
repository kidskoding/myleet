from solution import max_subarray_sum_circular


def test_max_subarray_sum_circular_non_wrapping():
    assert max_subarray_sum_circular([1, -2, 3, -2]) == 3


def test_max_subarray_sum_circular_wraps():
    assert max_subarray_sum_circular([5, -3, 5]) == 10


def test_max_subarray_sum_circular_all_negative():
    assert max_subarray_sum_circular([-3, -2, -3]) == -2


def test_max_subarray_sum_circular_wraps_by_one():
    assert max_subarray_sum_circular([3, -1, 2, -1]) == 4


def test_large_best_run_wraps_around():
    n = 30_000
    nums = [2] * 1_000 + [-3] * (n - 2_000) + [2] * 1_000
    assert max_subarray_sum_circular(nums) == 4_000


SPEED = {"expected": "O(n)", "growth": 1, "max_n": 30_000}


def speed_case(n: int):
    nums = [(i * 7919) % 60_001 - 30_000 for i in range(n)]
    return lambda: max_subarray_sum_circular(nums)
