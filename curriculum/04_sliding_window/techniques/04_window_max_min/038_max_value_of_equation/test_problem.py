from solution import find_max_value_of_equation


def test_find_max_value_of_equation_normal():
    assert find_max_value_of_equation([[1, 3], [2, 0], [5, 10], [6, -10]], 1) == 4


def test_find_max_value_of_equation_wider_k():
    assert find_max_value_of_equation([[0, 0], [3, 0], [9, 2]], 3) == 3


def test_large_best_peaks_must_be_within_k():
    n, peak = 50_000, 10**8
    points = [[x, 0] for x in range(n)]
    for x in (0, 10_000, 35_000, n - 1):
        points[x][1] = peak
    assert find_max_value_of_equation(points, 30_000) == 2 * peak + 25_000


SPEED = {"expected": "O(n)", "growth": 1, "max_n": 50_000}


def speed_case(n: int):
    points = [[x, (x * 7_919) % 1_001] for x in range(n)]
    return lambda: find_max_value_of_equation(points, n)
