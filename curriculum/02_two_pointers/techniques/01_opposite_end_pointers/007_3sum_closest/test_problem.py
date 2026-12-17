import random

from solution import three_sum_closest


def test_three_sum_closest_normal():
    assert three_sum_closest([-1, 2, 1, -4], 1) == 2


def test_three_sum_closest_exact_match():
    assert three_sum_closest([0, 0, 0], 1) == 0


def test_large_target_off_the_sum_lattice():
    nums = [3 * v for v in range(-249, 251)]
    for seed, target, closest in ((7, 100, 99), (1, -1000, -999), (2, 2000, 2001), (3, -2, -3), (4, 1234, 1233)):
        random.Random(seed).shuffle(nums)
        assert three_sum_closest(nums, target) == closest


SPEED = {"expected": "O(n²)", "growth": 2, "max_n": 500}


def speed_case(n: int):
    cases = []
    for seed, target in ((7, 100), (1, -1000), (2, 2000)):
        nums = [3 * v for v in range(-(n // 2) + 1, n - n // 2 + 1)]
        random.Random(seed).shuffle(nums)
        cases.append((nums, target))
    return lambda: [three_sum_closest(nums, target) for nums, target in cases]
