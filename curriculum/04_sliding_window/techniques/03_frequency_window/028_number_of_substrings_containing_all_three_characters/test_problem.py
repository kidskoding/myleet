from solution import number_of_substrings


def test_number_of_substrings_normal():
    assert number_of_substrings("abcabc") == 10


def test_number_of_substrings_skewed():
    assert number_of_substrings("aaacb") == 3


def test_number_of_substrings_minimum():
    assert number_of_substrings("abc") == 1


def test_large_three_long_blocks():
    m = 16_666
    assert number_of_substrings("a" * m + "b" * m + "c" * m) == m * m


SPEED = {"expected": "O(n)", "growth": 1, "max_n": 49_998}


def speed_case(n: int):
    m = n // 3
    s = "a" * m + "b" * m + "c" * m
    return lambda: number_of_substrings(s)
