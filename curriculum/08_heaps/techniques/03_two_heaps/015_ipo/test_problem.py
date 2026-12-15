from solution import find_maximized_capital


def test_find_maximized_capital_normal():
    assert find_maximized_capital(2, 0, [1, 2, 3], [0, 1, 1]) == 4


def test_find_maximized_capital_no_affordable_project():
    assert find_maximized_capital(1, 0, [5], [1]) == 0


def test_find_maximized_capital_single_project():
    assert find_maximized_capital(1, 0, [1], [0]) == 1


def test_large_many_rounds_with_unaffordable_projects():
    n = 50_000
    profits = [10_000] * n + [i % 10 + 1 for i in range(n)]
    capital = [10**9] * n + [0] * n
    assert find_maximized_capital(n, 0, profits, capital) == (n // 10) * 55
