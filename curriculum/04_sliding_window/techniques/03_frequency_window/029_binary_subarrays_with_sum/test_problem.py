from solution import num_subarrays_with_sum


def test_num_subarrays_with_sum_normal():
    assert num_subarrays_with_sum([1, 0, 1, 0, 1], 2) == 4


def test_num_subarrays_with_sum_all_zeros():
    assert num_subarrays_with_sum([0, 0, 0, 0, 0], 0) == 15


def test_large_two_ones_far_apart():
    m = 9_999
    nums = [0] * m + [1] + [0] * m + [1] + [0] * m
    assert num_subarrays_with_sum(nums, 1) == 2 * (m + 1) ** 2


SPEED = {"expected": "O(n)", "growth": 1, "max_n": 29_999}


def speed_case(n: int):
    m = (n - 2) // 3
    nums = [0] * m + [1] + [0] * m + [1] + [0] * m
    return lambda: num_subarrays_with_sum(nums, 1)
