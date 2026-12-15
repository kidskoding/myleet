from solution import min_window_subsequence


def test_min_window_subsequence_normal():
    assert min_window_subsequence("abcdebdde", "bde") == "bcde"


def test_min_window_subsequence_no_window():
    assert min_window_subsequence("abc", "xyz") == ""


def test_large_many_starts_reach_the_same_end():
    m = 50_000
    s1 = "a" * m + "b" * m + "c"
    assert min_window_subsequence(s1, "abc") == "a" + "b" * m + "c"
