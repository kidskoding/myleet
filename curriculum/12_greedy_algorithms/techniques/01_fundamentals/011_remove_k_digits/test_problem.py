from solution import remove_k_digits


def test_remove_k_digits_normal():
    assert remove_k_digits("1432219", 3) == "1219"


def test_remove_k_digits_strips_leading_zero():
    assert remove_k_digits("10200", 1) == "200"


def test_remove_k_digits_removes_everything():
    assert remove_k_digits("10", 2) == "0"


def test_large_non_decreasing_drops_the_tail():
    m = 50_000
    assert remove_k_digits("1" * m + "2" * m, m) == "1" * m
