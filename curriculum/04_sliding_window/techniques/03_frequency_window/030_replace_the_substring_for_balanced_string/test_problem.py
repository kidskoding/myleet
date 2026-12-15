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
