from solution import subarrays_div_by_k


def test_subarrays_div_by_k_normal():
    assert subarrays_div_by_k([4, 5, 0, -2, -3, 1], 5) == 7


def test_subarrays_div_by_k_single_element_divisible():
    assert subarrays_div_by_k([5], 5) == 1


def test_subarrays_div_by_k_no_match():
    assert subarrays_div_by_k([1, 2, 3], 100) == 0


def test_large_every_subarray_divisible_with_negatives():
    n = 30_000
    nums = [3, -6] * (n // 2)
    assert subarrays_div_by_k(nums, 3) == n * (n + 1) // 2


SPEED = {"expected": "O(n)", "growth": 1, "max_n": 30_000}


def speed_case(n: int):
    nums = [(i * 7) % 19 - 9 for i in range(n)]
    return lambda: subarrays_div_by_k(nums, 5)
