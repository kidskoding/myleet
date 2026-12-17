from solution import max_score


def test_max_score_takes_from_both_ends():
    assert max_score([1, 2, 3, 4, 5, 6, 1], 3) == 12


def test_max_score_takes_all():
    assert max_score([2, 2, 2], 2) == 4


def test_max_score_whole_array():
    assert max_score([9, 7, 7, 9, 7, 7, 9], 7) == 55


def test_large_uneven_split_between_ends():
    left, middle, right = 15_000, 50_000, 35_000
    card_points = [5] * left + [1] * middle + [5] * right
    assert max_score(card_points, left + right) == 5 * (left + right)


SPEED = {"expected": "O(n)", "growth": 1, "max_n": 100_000}


def speed_case(n: int):
    card_points = [(i * 7_919) % 10_000 + 1 for i in range(n)]
    return lambda: max_score(card_points, n // 2)
