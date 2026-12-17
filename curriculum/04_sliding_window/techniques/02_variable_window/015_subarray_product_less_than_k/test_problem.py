from solution import num_subarray_product_less_than_k


def test_num_subarray_product_less_than_k_normal():
    assert num_subarray_product_less_than_k([10, 5, 2, 6], 100) == 8


def test_num_subarray_product_less_than_k_all_qualify():
    assert num_subarray_product_less_than_k([1, 1, 1], 2) == 6


def test_num_subarray_product_less_than_k_none_qualify():
    assert num_subarray_product_less_than_k([10, 20], 5) == 0


def test_num_subarray_product_less_than_k_single_element():
    assert num_subarray_product_less_than_k([5], 10) == 1


def test_num_subarray_product_less_than_k_k_is_one():
    assert num_subarray_product_less_than_k([1, 1, 1], 1) == 0


def test_large_one_blocker_in_a_sea_of_ones():
    n = 30_000
    for blocker in (n // 2, n // 5):
        nums = [1] * n
        nums[blocker] = 1_000
        left, right = blocker, n - blocker - 1
        expected = left * (left + 1) // 2 + right * (right + 1) // 2
        assert num_subarray_product_less_than_k(nums, 1_000) == expected


SPEED = {"expected": "O(n)", "growth": 1, "max_n": 30_000}


def speed_case(n: int):
    nums = [1] * n
    nums[n // 2] = 1_000
    return lambda: num_subarray_product_less_than_k(nums, 1_000)
