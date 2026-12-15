from solution import continuous_subarrays


def test_continuous_subarrays_normal():
    assert continuous_subarrays([5, 4, 2, 4]) == 8


def test_continuous_subarrays_all_within_range():
    assert continuous_subarrays([1, 2, 3]) == 6


def test_large_two_bands_that_cannot_join():
    m = 50_000
    nums = [1 + i % 3 for i in range(m)] + [7 + i % 3 for i in range(m)]
    assert continuous_subarrays(nums) == m * (m + 1)
