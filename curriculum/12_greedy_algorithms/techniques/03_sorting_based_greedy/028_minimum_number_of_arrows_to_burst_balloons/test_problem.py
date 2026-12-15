import random

from solution import find_min_arrow_shots


def test_find_min_arrow_shots_normal():
    assert find_min_arrow_shots([[10, 16], [2, 8], [1, 6], [7, 12]]) == 2


def test_find_min_arrow_shots_no_overlap():
    assert find_min_arrow_shots([[1, 2], [3, 4], [5, 6]]) == 3


def test_find_min_arrow_shots_single_balloon():
    assert find_min_arrow_shots([[1, 2]]) == 1


def test_find_min_arrow_shots_empty():
    assert find_min_arrow_shots([]) == 0


def test_find_min_arrow_shots_touching_balloons_share_an_arrow():
    assert find_min_arrow_shots([[1, 2], [2, 3]]) == 1


def test_large_pairs_share_an_arrow():
    groups = 30_000
    points = [[3 * i, 3 * i + 2] for i in range(groups)]
    points += [[3 * i + 1, 3 * i + 2] for i in range(groups)]
    random.Random(9).shuffle(points)
    assert find_min_arrow_shots(points) == groups
