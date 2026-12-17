from solution import max_profit


def test_max_profit_normal():
    assert max_profit([7, 1, 5, 3, 6, 4]) == 5


def test_max_profit_no_profit():
    assert max_profit([7, 6, 4, 3, 1]) == 0


def test_max_profit_single_price():
    assert max_profit([5]) == 0


def test_max_profit_empty():
    assert max_profit([]) == 0


def test_large_slow_decline_then_one_spike():
    n = 100_000
    prices = [10_000 - i // 10 for i in range(n)]
    prices[-1] = 10_000
    assert max_profit(prices) == 9_999


SPEED = {"expected": "O(n)", "growth": 1, "max_n": 100_000}


def speed_case(n: int):
    prices = [10_000 - i // 10 for i in range(n)]
    prices[-1] = 10_000
    return lambda: max_profit(prices)
