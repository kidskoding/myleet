from solution import median_sliding_window


def test_median_sliding_window_odd_window():
    nums = [1, 3, -1, -3, 5, 3, 6, 7]
    assert median_sliding_window(nums, 3) == [1.0, -1.0, -1.0, 3.0, 5.0, 6.0]


def test_median_sliding_window_with_repeats():
    nums = [1, 2, 3, 4, 2, 3, 1, 4, 2]
    assert median_sliding_window(nums, 3) == [2, 3, 3, 3, 2, 3, 2]


def test_median_sliding_window_even_window_averages():
    assert median_sliding_window([1, 4, 2, 3], 2) == [2.5, 3.0, 2.5]


def test_median_sliding_window_window_of_one():
    assert median_sliding_window([5, -2, 7], 1) == [5.0, -2.0, 7.0]


def test_large_interleaved_window():
    n, k = 100_000, 50_001
    nums = [i if i % 2 == 0 else -i for i in range(n)]
    expected = [float(nums[start]) for start in range(n - k + 1)]
    assert median_sliding_window(nums, k) == expected
