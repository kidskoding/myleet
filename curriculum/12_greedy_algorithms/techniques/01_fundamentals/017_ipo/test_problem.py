import random

from solution import find_maximized_capital


def test_find_maximized_capital_two_projects():
    assert find_maximized_capital(2, 0, [1, 2, 3], [0, 1, 1]) == 4


def test_find_maximized_capital_three_projects():
    assert find_maximized_capital(3, 0, [1, 2, 3], [0, 1, 2]) == 6


def test_large_each_project_unlocks_the_next():
    n = 50_000
    capital = list(range(n))
    random.Random(7).shuffle(capital)
    assert find_maximized_capital(n, 0, [1] * n, capital) == n
