from solution import num_of_subarrays


def test_num_of_subarrays_normal():
    assert num_of_subarrays([2, 2, 2, 2, 5, 5, 5, 8], 3, 4) == 3


def test_num_of_subarrays_mostly_qualifying():
    assert num_of_subarrays([11, 13, 17, 23, 29, 31, 7, 5, 2, 3], 3, 5) == 6


def test_num_of_subarrays_none_qualify():
    assert num_of_subarrays([1, 1, 1, 1], 2, 5) == 0


def test_large_half_the_windows_qualify():
    m = 50_000
    arr = [4] * m + [6] * m
    assert num_of_subarrays(arr, m, 5) == m // 2 + 1


SPEED = {"expected": "O(n)", "growth": 1, "max_n": 100_000}


def speed_case(n: int):
    arr = [(i * 37) % 100 + 1 for i in range(n)]
    return lambda: num_of_subarrays(arr, n // 2, 50)
