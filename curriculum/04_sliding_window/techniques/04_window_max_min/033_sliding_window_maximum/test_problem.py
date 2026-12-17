from solution import max_sliding_window


def test_max_sliding_window_single_element():
    assert max_sliding_window([1], 1) == [1]


def test_max_sliding_window_normal():
    assert max_sliding_window([1, 3, -1, -3, 5, 3, 6, 7], 3) == [3, 3, 5, 5, 6, 7]


def test_max_sliding_window_k_equals_length():
    assert max_sliding_window([9, 11], 2) == [11]


def test_max_sliding_window_decreasing():
    assert max_sliding_window([4, 3, 2, 1], 2) == [4, 3, 2]


def test_large_maximum_is_the_last_even_index():
    n, k = 100_000, 50_000
    nums = [i // 20 if i % 2 == 0 else -10_000 for i in range(n)]
    expected = [(end - end % 2) // 20 for end in range(k - 1, n)]
    assert max_sliding_window(nums, k) == expected


SPEED = {"expected": "O(n)", "growth": 1, "max_n": 100_000}


def speed_case(n: int):
    nums = [(i * 7_919) % 20_001 - 10_000 for i in range(n)]
    return lambda: max_sliding_window(nums, n // 2)
