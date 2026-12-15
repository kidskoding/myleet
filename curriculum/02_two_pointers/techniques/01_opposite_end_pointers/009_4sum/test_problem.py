import random

from solution import four_sum


def test_four_sum_empty():
    assert four_sum([], 0) == []


def test_four_sum_normal():
    result = sorted(sorted(quad) for quad in four_sum([1, 0, -1, 0, -2, 2], 0))
    expected = sorted(sorted(quad) for quad in [[-2, -1, 1, 2], [-2, 0, 0, 2], [-1, 0, 0, 1]])
    assert result == expected


def test_large_many_repeated_values():
    values = range(-20, 21)
    nums = [v for v in values for _ in range(10)]
    random.Random(9).shuffle(nums)
    expected = sorted([a, b, c, -a - b - c] for a in values for b in values for c in values if a <= b <= c <= -a - b - c <= 20)
    result = sorted(sorted(quad) for quad in four_sum(nums, 0))
    assert result == expected
