from solution import min_window_subsequence


def test_min_window_subsequence_normal():
    assert min_window_subsequence("abcdebdde", "bde") == "bcde"


def test_min_window_subsequence_no_window():
    assert min_window_subsequence("abc", "xyz") == ""


def test_large_many_starts_reach_the_same_end():
    m = 9_999
    for a, b, c in ("abc", "pqr"):
        s1 = a * m + b * m + c
        assert min_window_subsequence(s1, a + b + c) == a + b * m + c


SPEED = {"expected": "O(n·m)", "growth": 1, "max_n": 19_999}


def speed_case(n: int):
    m = (n - 1) // 2
    s1 = "a" * m + "b" * m + "c"
    return lambda: min_window_subsequence(s1, "abc")
