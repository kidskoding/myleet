from solution import maximum_robots


def test_maximum_robots_normal():
    assert maximum_robots([3, 6, 1, 3, 4], [2, 1, 3, 4, 5], 25) == 3


def test_maximum_robots_budget_too_small():
    assert maximum_robots([11, 12, 19], [10, 8, 7], 19) == 0


def test_large_window_avoids_the_slow_chargers():
    n, size = 50_000, 20_000
    charge_times = [100_000 if i % 25_000 == 0 else 1 for i in range(n)]
    running_costs = [1] * n
    assert maximum_robots(charge_times, running_costs, size * size + 1) == size


SPEED = {"expected": "O(n)", "growth": 1, "max_n": 50_000}


def speed_case(n: int):
    charge_times = [(i * 7_919) % 100_000 + 1 for i in range(n)]
    running_costs = [1] * n
    return lambda: maximum_robots(charge_times, running_costs, (n // 2) ** 2 + 100_000)
