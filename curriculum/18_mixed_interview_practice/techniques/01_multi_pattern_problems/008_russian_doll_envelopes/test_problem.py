import random

from solution import max_envelopes


def test_max_envelopes_normal():
    assert max_envelopes([[5, 4], [6, 4], [6, 7], [2, 3]]) == 3


def test_max_envelopes_all_identical():
    assert max_envelopes([[1, 1], [1, 1], [1, 1]]) == 1


def test_max_envelopes_equal_widths_do_not_nest():
    assert max_envelopes([[1, 1], [1, 2], [1, 3]]) == 1


def test_large_two_heights_per_width():
    m = 15_000
    envelopes = [[w, 2 * w + extra] for w in range(1, m + 1) for extra in (0, 1)]
    random.Random(7).shuffle(envelopes)
    assert max_envelopes(envelopes) == m
