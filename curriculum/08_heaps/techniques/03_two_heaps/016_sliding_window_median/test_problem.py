from solution import median_sliding_window


def test_median_sliding_window_normal():
    result = median_sliding_window([1, 3, -1, -3, 5, 3, 6, 7], 3)
    assert result == [1, -1, -1, 3, 5, 6]


def test_median_sliding_window_size_one():
    assert median_sliding_window([1, 2, 3], 1) == [1, 2, 3]


def test_median_sliding_window_even_window():
    result = median_sliding_window([1, 2, 3, 4], 2)
    assert result == [1.5, 2.5, 3.5]


def test_large_wide_window_with_one_middle_value_each():
    n = 50_000
    k = 25_001
    nums = []
    for i in range(n):
        scrambled = i * 2_654_435_761 % 2**32 >> 12
        if i % k == 0:
            nums.append(i // k)
        elif i % k % 2:
            nums.append(-(10**6) - scrambled)
        else:
            nums.append(10**6 + scrambled)
    expected = [-(-start // k) for start in range(n - k + 1)]
    assert median_sliding_window(nums, k) == expected
