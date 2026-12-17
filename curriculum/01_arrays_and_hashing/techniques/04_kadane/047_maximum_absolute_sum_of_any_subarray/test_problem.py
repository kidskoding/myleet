from solution import max_absolute_sum


def test_max_absolute_sum_negative_run_wins():
    assert max_absolute_sum([1, -3, 2, 3, -4]) == 5


def test_max_absolute_sum_longer():
    assert max_absolute_sum([2, -5, 1, -4, 3, -2]) == 8


def test_max_absolute_sum_all_positive():
    assert max_absolute_sum([1, 2, 3]) == 6


def test_max_absolute_sum_all_negative():
    assert max_absolute_sum([-3, -2]) == 5


def test_large_negative_block_beats_positive_block():
    n = 100_000
    nums = [0] * n
    nums[100:1_600] = [1] * 1_500
    nums[n - 3_000 : n - 2_000] = [-2] * 1_000
    assert max_absolute_sum(nums) == 2_000


SPEED = {"expected": "O(n)", "growth": 1, "max_n": 100_000}


def speed_case(n: int):
    nums = [(i * 7919) % 20_001 - 10_000 for i in range(n)]
    return lambda: max_absolute_sum(nums)
