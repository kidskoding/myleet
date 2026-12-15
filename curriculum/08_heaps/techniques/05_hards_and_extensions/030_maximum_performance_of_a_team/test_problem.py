from solution import max_performance


def test_max_performance_two_engineers():
    assert max_performance(6, [2, 10, 3, 1, 5, 8], [5, 4, 3, 9, 7, 2], 2) == 60


def test_max_performance_three_engineers():
    assert max_performance(6, [2, 10, 3, 1, 5, 8], [5, 4, 3, 9, 7, 2], 3) == 68


def test_large_faster_engineers_are_less_efficient():
    n = 50_000
    k = 1_000
    speed = [n - i for i in range(n)]
    efficiency = [i + 1 for i in range(n)]
    best = 0
    for j in range(n):
        size = min(k, n - j)
        top_speeds = size * (n - j) - size * (size - 1) // 2
        best = max(best, (j + 1) * top_speeds)
    assert max_performance(n, speed, efficiency, k) == best % (10**9 + 7)
