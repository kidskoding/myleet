import random

from solution import minimum_total


def test_minimum_total_single_row():
    assert minimum_total([[1]]) == 1


def test_minimum_total_normal():
    triangle = [[2], [3, 4], [6, 5, 7], [4, 1, 8, 3]]
    assert minimum_total(triangle) == 11


def test_large_planted_negative_path():
    rng = random.Random(12)
    rows = 200
    triangle = [[rng.randint(0, 9) for _ in range(r + 1)] for r in range(rows)]
    for r in range(rows):
        triangle[r][r // 2] = -1
    assert minimum_total(triangle) == -rows
