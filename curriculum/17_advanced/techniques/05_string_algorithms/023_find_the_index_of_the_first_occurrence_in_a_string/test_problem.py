from solution import build_failure_table, str_str


def test_str_str_found():
    assert str_str("sadbutsad", "sad") == 0


def test_str_str_not_found():
    assert str_str("leetcode", "leeto") == -1


def test_str_str_empty_needle():
    assert str_str("abc", "") == 0


def test_build_failure_table_with_repeats():
    assert build_failure_table("aabaaab") == [0, 1, 0, 1, 2, 2, 3]


def test_build_failure_table_no_repeats():
    assert build_failure_table("abc") == [0, 0, 0]


def test_str_str_needle_longer_than_haystack():
    assert str_str("ab", "abc") == -1


def test_large_near_miss_at_every_position():
    n = 10_000
    haystack = "a" * (n - 1) + "b"
    for m in (4_000, 4_500, 5_000, 5_500, 6_000):
        needle = "a" * (m - 1) + "b"
        assert str_str(haystack, needle) == n - m


def test_large_failure_table_with_almost_no_borders():
    m = 10_000
    assert build_failure_table("a" + "b" * (m - 2) + "a") == [0] * (m - 1) + [1]
