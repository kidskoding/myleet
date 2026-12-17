from solution import subarrays_with_k_distinct


def test_subarrays_with_k_distinct_normal():
    assert subarrays_with_k_distinct([1, 2, 1, 2, 3], 2) == 7


def test_subarrays_with_k_distinct_three():
    assert subarrays_with_k_distinct([1, 2, 1, 3, 4], 3) == 3


def test_subarrays_with_k_distinct_k_is_one():
    assert subarrays_with_k_distinct([1, 1, 2], 1) == 4


def test_large_two_alternating_halves_split_by_a_third_value():
    m = 4_999
    half = 2 * m
    for left, right in (([1, 2], [1, 2]), ([7, 9], [4, 5])):
        nums = left * m + [3] + right * m
        assert subarrays_with_k_distinct(nums, 2) == 2 * (half * (half - 1) // 2) + 2


SPEED = {"expected": "O(n)", "growth": 1, "max_n": 19_997}


def speed_case(n: int):
    nums = [1 + i % 2 for i in range(n)]
    return lambda: subarrays_with_k_distinct(nums, 2)
