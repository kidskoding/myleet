from solution import equal_substring


def test_equal_substring_full_budget():
    assert equal_substring("abcd", "bcdf", 3) == 3


def test_equal_substring_tight_budget():
    assert equal_substring("abcd", "cdef", 3) == 1


def test_equal_substring_zero_budget():
    assert equal_substring("abcd", "acde", 0) == 1


def test_large_alternating_costs():
    n = 100_000
    assert equal_substring("a" * n, "ab" * (n // 2), 25_000) == 50_001


SPEED = {"expected": "O(n)", "growth": 1, "max_n": 100_000}


def speed_case(n: int):
    s = "a" * n
    t = "ab" * (n // 2)
    return lambda: equal_substring(s, t, n // 4)
