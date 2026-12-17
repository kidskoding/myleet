import random

from solution import num_rescue_boats


def test_num_rescue_boats_single_person():
    assert num_rescue_boats([3], 3) == 1


def test_num_rescue_boats_pairs_fit():
    assert num_rescue_boats([3, 2, 2, 1], 3) == 3


def test_num_rescue_boats_all_pair():
    assert num_rescue_boats([1, 2], 3) == 1


def test_large_everyone_pairs_exactly_to_the_limit():
    limit = 30_000
    light = list(range(1, 25_001))
    people = light + [limit - w for w in light]
    random.Random(5).shuffle(people)
    assert num_rescue_boats(people, limit) == 25_000


SPEED = {"expected": "O(n log n)", "growth": 1, "max_n": 50_000}


def speed_case(n: int):
    limit = 30_000
    light = list(range(1, n // 2 + 1))
    people = light + [limit - w for w in light]
    random.Random(5).shuffle(people)
    return lambda: num_rescue_boats(people, limit)
