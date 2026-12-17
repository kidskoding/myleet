from solution import find_max_average


def test_find_max_average_single_element():
    assert find_max_average([5], 1) == 5.0


def test_find_max_average_normal():
    assert find_max_average([1, 12, -5, -6, 50, 3], 4) == 12.75


def test_find_max_average_k_equals_one():
    assert find_max_average([0, 4, 0, 3, 2], 1) == 4.0


def test_find_max_average_all_negative():
    assert find_max_average([-1, -12, -5, -6, -50, -3], 2) == -5.5


def test_large_best_window_at_the_end():
    n, k = 100_000, 50_000
    head = [-10_000 + i % 5 for i in range(n - k)]
    tail = [10_000 - i % 3 for i in range(k)]
    assert find_max_average(head + tail, k) == sum(tail) / k


SPEED = {"expected": "O(n)", "growth": 1, "max_n": 100_000}


def speed_case(n: int):
    nums = [(i * 7_919) % 20_001 - 10_000 for i in range(n)]
    return lambda: find_max_average(nums, n // 2)
