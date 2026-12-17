from solution import num_subarray_product_less_than_k


def test_num_subarray_product_less_than_k_normal():
    assert num_subarray_product_less_than_k([10, 5, 2, 6], 100) == 8


def test_num_subarray_product_less_than_k_zero_k():
    assert num_subarray_product_less_than_k([1, 2, 3], 0) == 0


def test_large_long_runs_of_ones():
    n = 30_000
    for blocker in (n // 2, n // 3):
        nums = [1] * n
        nums[blocker] = 2
        left_run, right_run = blocker, n - blocker - 1
        expected = left_run * (left_run + 1) // 2 + right_run * (right_run + 1) // 2
        assert num_subarray_product_less_than_k(nums, 2) == expected


SPEED = {"expected": "O(n)", "growth": 1, "max_n": 30_000}


def speed_case(n: int):
    nums = [1] * n
    return lambda: num_subarray_product_less_than_k(nums, 2)
