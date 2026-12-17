from solution import max_subarray


def test_max_subarray_normal():
    assert max_subarray([-2, 1, -3, 4, -1, 2, 1, -5, 4]) == 6


def test_max_subarray_all_negative():
    assert max_subarray([-3, -1, -2]) == -1


def test_max_subarray_single_element():
    assert max_subarray([5]) == 5


def test_large_best_block_among_negatives():
    n = 100_000
    nums = [-1] * n
    nums[20_000:21_000] = [2] * 1_000
    nums[60_000:60_500] = [3] * 500
    assert max_subarray(nums) == 2_000


SPEED = {"expected": "O(n)", "growth": 1, "max_n": 100_000}


def speed_case(n: int):
    nums = [(i * 7919) % 20_001 - 10_000 for i in range(n)]
    return lambda: max_subarray(nums)
