import random

from solution import three_sum_closest


def test_three_sum_closest_normal():
    assert three_sum_closest([-1, 2, 1, -4], 1) == 2


def test_three_sum_closest_exact_match():
    assert three_sum_closest([0, 0, 0], 1) == 0


def test_large_target_off_the_sum_lattice():
    nums = [3 * v for v in range(-333, 334)] + [3 * v for v in range(-241, 242)]
    random.Random(7).shuffle(nums)
    assert three_sum_closest(nums, 100) == 99
