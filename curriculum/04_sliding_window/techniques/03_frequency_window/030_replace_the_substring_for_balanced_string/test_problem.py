from solution import balanced_string


def test_balanced_string_already_balanced():
    assert balanced_string("QWER") == 0


def test_balanced_string_one_replacement():
    assert balanced_string("QQWE") == 1


def test_balanced_string_two_replacements():
    assert balanced_string("QQQW") == 2


def test_balanced_string_one_letter_only():
    assert balanced_string("QQQQ") == 3


def test_large_two_letters_in_excess():
    s = "Q" * 15_000 + "W" * 15_000 + "E" * 5_000 + "R" * 5_000
    assert balanced_string(s) == 10_000


SPEED = {"expected": "O(n)", "growth": 1, "max_n": 40_000}


def speed_case(n: int):
    q = n // 8
    s = "Q" * (3 * q) + "W" * (3 * q) + "E" * q + "R" * q
    return lambda: balanced_string(s)
