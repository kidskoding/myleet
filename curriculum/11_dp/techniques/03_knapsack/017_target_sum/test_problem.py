import math

from solution import find_target_sum_ways


def test_find_target_sum_ways_normal():
    assert find_target_sum_ways([1, 1, 1, 1, 1], 3) == 5


def test_find_target_sum_ways_single_zero_target():
    assert find_target_sum_ways([1], 1) == 1


def test_find_target_sum_ways_no_way():
    assert find_target_sum_ways([1], 2) == 0


def test_find_target_sum_ways_zeros_double_the_count():
    assert find_target_sum_ways([0, 0, 0, 0, 0, 0, 0, 0, 1], 1) == 256


def test_find_target_sum_ways_negative_target():
    assert find_target_sum_ways([1, 1, 1, 1, 1], -3) == 5


def test_large_twenty_equal_values_many_targets():
    for value in (1, 2, 3, 5):
        for k in range(-20, 21, 2):
            ways = math.comb(20, (20 + k) // 2)
            assert find_target_sum_ways([value] * 20, value * k) == ways
