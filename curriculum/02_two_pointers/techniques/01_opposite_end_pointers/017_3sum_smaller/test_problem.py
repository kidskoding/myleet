import random
from math import comb

from solution import three_sum_smaller


def test_three_sum_smaller_normal():
    assert three_sum_smaller([-2, 0, 1, 3], 2) == 2


def test_three_sum_smaller_empty():
    assert three_sum_smaller([], 0) == 0


def test_three_sum_smaller_too_short():
    assert three_sum_smaller([0], 0) == 0


def test_large_three_repeated_values():
    a = b = c = 550
    nums = [-1] * a + [0] * b + [1] * c
    random.Random(17).shuffle(nums)
    expected = comb(a, 3) + comb(a, 2) * b + comb(a, 2) * c + a * comb(b, 2)
    assert three_sum_smaller(nums, 0) == expected


SPEED = {"expected": "O(n²)", "growth": 2, "max_n": 1_650}


def speed_case(n: int):
    rng = random.Random(17)
    nums = [rng.randint(-100, 100) for _ in range(n)]
    return lambda: three_sum_smaller(nums, 0)
