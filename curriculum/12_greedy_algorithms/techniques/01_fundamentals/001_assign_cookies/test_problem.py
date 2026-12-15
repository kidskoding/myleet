import random

from solution import assign_cookies


def test_assign_cookies_normal():
    assert assign_cookies([1, 2, 3], [1, 1]) == 1


def test_assign_cookies_all_satisfied():
    assert assign_cookies([1, 2], [1, 2, 3]) == 2


def test_assign_cookies_empty_children():
    assert assign_cookies([], [1, 2, 3]) == 0


def test_assign_cookies_empty_cookies():
    assert assign_cookies([1, 2, 3], []) == 0


def test_large_children_need_the_big_cookies():
    n = 15_000
    rng = random.Random(1)
    g = list(range(n + 1, 2 * n + 1))
    s = list(range(1, 2 * n + 1))
    rng.shuffle(g)
    rng.shuffle(s)
    assert assign_cookies(g, s) == n
