import random

from solution import merge_stones


def test_merge_stones_pairs():
    assert merge_stones([3, 2, 4, 1], 2) == 20


def test_merge_stones_impossible():
    assert merge_stones([3, 2, 4, 1], 3) == -1


def test_merge_stones_triples():
    assert merge_stones([3, 5, 1, 2, 6], 3) == 25


def test_merge_stones_single_pile():
    assert merge_stones([4], 2) == 0


def test_large_twenty_nine_random_piles():
    rng = random.Random(39)
    stones = [rng.randint(1, 100) for _ in range(29)]
    assert merge_stones(stones, 3) == 3829
