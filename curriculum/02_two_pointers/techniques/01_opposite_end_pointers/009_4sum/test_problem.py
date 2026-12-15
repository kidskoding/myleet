import random

from solution import four_sum


def test_four_sum_empty():
    assert four_sum([], 0) == []


def test_four_sum_normal():
    result = sorted(sorted(quad) for quad in four_sum([1, 0, -1, 0, -2, 2], 0))
    expected = sorted(sorted(quad) for quad in [[-2, -1, 1, 2], [-2, 0, 0, 2], [-1, 0, 0, 1]])
    assert result == expected


def test_large_many_repeated_values():
    values = range(-24, 25)
    nums = [v for v in values for _ in range(4)]
    for seed, target in ((9, 0), (3, 7), (5, -13)):
        random.Random(seed).shuffle(nums)
        expected = sorted(
            [a, b, c, target - a - b - c]
            for a in values
            for b in values
            for c in values
            if a <= b <= c <= target - a - b - c <= 24
        )
        result = sorted(sorted(quad) for quad in four_sum(nums, target))
        assert result == expected
