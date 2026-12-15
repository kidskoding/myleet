import random
from math import comb

from solution import three_sum_multi


def test_three_sum_multi_distinct_values():
    assert three_sum_multi([1, 1, 2, 2, 3, 3, 4, 4, 5, 5], 8) == 20


def test_three_sum_multi_repeated_values():
    assert three_sum_multi([1, 1, 2, 2, 2, 2], 5) == 12


def test_large_three_repeated_values():
    p = q = r = 600
    arr = [1] * p + [2] * q + [3] * r
    random.Random(18).shuffle(arr)
    assert three_sum_multi(arr, 6) == (p * q * r + comb(q, 3)) % (10**9 + 7)
