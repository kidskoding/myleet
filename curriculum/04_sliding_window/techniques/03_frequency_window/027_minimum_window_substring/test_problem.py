from solution import min_window


def test_min_window_normal():
    assert min_window("ADOBECODEBANC", "ABC") == "BANC"


def test_min_window_no_valid_window():
    assert min_window("a", "aa") == ""


def test_min_window_no_matching_characters():
    assert min_window("a", "b") == ""


def test_min_window_exact_match():
    assert min_window("a", "a") == "a"


def test_min_window_repeated_characters_in_t():
    assert min_window("aaflslflsldkalskaaa", "aaa") == "aaa"


def test_large_tight_window_after_a_loose_one():
    tight = "B" + "D" * 20_000 + "C" + "D" * 10 + "A"
    s = "A" + "D" * 50_000 + tight + "D" * 29_000
    assert min_window(s, "ABC") == tight


SPEED = {"expected": "O(m + n)", "growth": 1, "max_n": 99_000}


def speed_case(n: int):
    half = n // 2
    s = "A" + "D" * half + "B" + "D" * (n - half - 3) + "C"
    return lambda: min_window(s, "ABC")
