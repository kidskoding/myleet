import random

from solution import three_sum


def test_three_sum_empty():
    assert three_sum([]) == []


def test_three_sum_no_triplet():
    assert three_sum([0, 1, 1]) == []


def test_three_sum_normal():
    result = sorted(sorted(triplet) for triplet in three_sum([-1, 0, 1, 2, -1, -4]))
    expected = sorted(sorted(triplet) for triplet in [[-1, -1, 2], [-1, 0, 1]])
    assert result == expected


def test_large_many_repeated_values():
    values = range(-100, 101)
    nums = [v for v in values for _ in range(10)]
    random.Random(6).shuffle(nums)
    expected = sorted([a, b, -a - b] for a in values for b in values if a <= b <= -a - b <= 100)
    result = sorted(sorted(triplet) for triplet in three_sum(nums))
    assert result == expected


SPEED = {"expected": "O(n²)", "growth": 2, "max_n": 2_000}


def speed_case(n: int):
    nums = random.Random(6).sample(range(-100_000, 100_001), n)
    return lambda: three_sum(nums)
