from solution import max_area


def test_max_area_normal():
    assert max_area([1, 8, 6, 2, 5, 4, 8, 3, 7]) == 49


def test_max_area_two_elements():
    assert max_area([1, 1]) == 1


def test_max_area_increasing_heights():
    assert max_area([1, 2, 3, 4, 5]) == 6


def test_large_two_tall_walls_near_the_ends():
    n = 100_000
    height = [1] * n
    height[10] = 10_000
    height[n - 11] = 10_000
    assert max_area(height) == 10_000 * (n - 21)


SPEED = {"expected": "O(n)", "growth": 1, "max_n": 100_000}


def speed_case(n: int):
    height = [(i * 7_919) % 10_001 for i in range(n)]
    return lambda: max_area(height)
