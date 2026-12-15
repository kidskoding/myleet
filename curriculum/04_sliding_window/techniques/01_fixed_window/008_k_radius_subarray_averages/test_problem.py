from solution import get_averages


def test_get_averages_normal():
    nums = [7, 4, 3, 9, 1, 8, 5, 2, 6]
    assert get_averages(nums, 3) == [-1, -1, -1, 5, 4, 4, -1, -1, -1]


def test_get_averages_radius_zero():
    assert get_averages([100000], 0) == [100000]


def test_get_averages_window_too_wide():
    assert get_averages([8], 100000) == [-1]


def test_large_alternating_values():
    n, k = 200_000, 50_000
    nums = [100_000 if i % 2 == 0 else 0 for i in range(n)]
    width = 2 * k + 1
    high = 100_000 * (k + 1) // width
    low = 100_000 * k // width
    middle = [high if (i - k) % 2 == 0 else low for i in range(k, n - k)]
    assert get_averages(nums, k) == [-1] * k + middle + [-1] * k
