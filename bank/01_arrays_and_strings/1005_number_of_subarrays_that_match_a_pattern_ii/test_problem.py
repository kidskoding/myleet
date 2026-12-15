from solution import count_matching_subarrays


def test_count_matching_subarrays_increasing():
    assert count_matching_subarrays([1, 2, 3, 4, 5, 6], [1, 1]) == 4


def test_count_matching_subarrays_mixed_pattern():
    assert count_matching_subarrays([1, 4, 4, 1, 3, 5, 5, 3], [1, 0, -1]) == 2


def test_count_matching_subarrays_all_equal():
    assert count_matching_subarrays([1, 1, 1, 1], [0]) == 3


def test_count_matching_subarrays_no_match():
    assert count_matching_subarrays([5, 4], [1]) == 0


def test_count_matching_subarrays_overlapping_matches():
    assert count_matching_subarrays([1, 2, 1, 2, 1], [1, -1]) == 2


def test_count_matching_subarrays_pattern_with_self_overlap():
    assert count_matching_subarrays([1, 2, 1, 2, 1, 2, 1], [1, -1, 1]) == 2


def test_large_flat_array_long_pattern():
    n = 200_001
    m = 100_000
    assert count_matching_subarrays([7] * n, [0] * m) == (n - 1) - m + 1
    assert count_matching_subarrays([7] * n, [0] * (m - 1) + [1]) == 0
