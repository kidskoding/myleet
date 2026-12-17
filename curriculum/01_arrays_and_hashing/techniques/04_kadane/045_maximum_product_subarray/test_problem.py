from solution import max_product_subarray


def test_max_product_subarray_normal():
    assert max_product_subarray([2, 3, -2, 4]) == 6


def test_max_product_subarray_negative_flip():
    assert max_product_subarray([-2, 0, -1]) == 0


def test_max_product_subarray_single_element():
    assert max_product_subarray([-5]) == -5


def test_max_product_subarray_two_negatives_cancel():
    assert max_product_subarray([-2, 3, -4]) == 24


def test_large_mostly_ones_with_two_negatives():
    n = 20_000
    nums = [1] * n
    nums[10] = -2
    nums[n // 2] = 3
    nums[n - 10] = -2
    assert max_product_subarray(nums) == 12
    assert max_product_subarray([-1] * n) == 1


SPEED = {"expected": "O(n)", "growth": 1, "max_n": 20_000}


def speed_case(n: int):
    nums = [1] * n
    nums[n // 3] = -2
    nums[n // 2] = 3
    nums[2 * n // 3] = -2
    return lambda: max_product_subarray(nums)
