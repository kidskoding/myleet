from solution import max_turbulence_size


def test_max_turbulence_size_normal():
    assert max_turbulence_size([9, 4, 2, 10, 7, 8, 8, 1, 9]) == 5


def test_max_turbulence_size_monotonic():
    assert max_turbulence_size([4, 8, 12, 16]) == 2


def test_max_turbulence_size_single():
    assert max_turbulence_size([100]) == 1


def test_max_turbulence_size_equal_pair():
    assert max_turbulence_size([9, 9]) == 1


def test_large_two_zigzags_split_by_a_tie():
    arr = [i % 2 for i in range(24_000)] + [(i + 1) % 2 for i in range(16_000)]
    assert max_turbulence_size(arr) == 24_000


SPEED = {"expected": "O(n)", "growth": 1, "max_n": 40_000}


def speed_case(n: int):
    arr = [i % 2 for i in range(n)]
    return lambda: max_turbulence_size(arr)
