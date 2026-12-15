import random

from solution import min_falling_path_sum


def test_min_falling_path_sum_normal():
    assert min_falling_path_sum([[2, 1, 3], [6, 5, 4], [7, 8, 9]]) == 13


def test_min_falling_path_sum_negatives():
    assert min_falling_path_sum([[-19, 57], [-40, -5]]) == -59


def test_min_falling_path_sum_single_cell():
    assert min_falling_path_sum([[7]]) == 7


def test_large_planted_zigzag_path():
    rng = random.Random(14)
    n = 100
    matrix = [[rng.randint(0, 100) for _ in range(n)] for _ in range(n)]
    for r in range(n):
        matrix[r][50 + r % 2] = -100
    assert min_falling_path_sum(matrix) == -100 * n
