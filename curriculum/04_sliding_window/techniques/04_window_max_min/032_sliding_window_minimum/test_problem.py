from solution import min_sliding_window


def test_min_sliding_window_single_element():
    assert min_sliding_window([5], 1) == [5]


def test_min_sliding_window_normal():
    assert min_sliding_window([1, 3, -1, -3, 5, 3, 6, 7], 3) == [-1, -3, -3, -3, 3, 3]


def test_min_sliding_window_decreasing():
    assert min_sliding_window([4, 3, 2, 1], 2) == [3, 2, 1]


def test_large_minimum_is_the_first_even_index():
    n, k = 100_000, 50_000
    nums = [i // 20 if i % 2 == 0 else 10_000 for i in range(n)]
    expected = [(i + i % 2) // 20 for i in range(n - k + 1)]
    assert min_sliding_window(nums, k) == expected


SPEED = {"expected": "O(n)", "growth": 1, "max_n": 100_000}


def speed_case(n: int):
    nums = [(i * 7_919) % 20_001 - 10_000 for i in range(n)]
    return lambda: min_sliding_window(nums, n // 2)
