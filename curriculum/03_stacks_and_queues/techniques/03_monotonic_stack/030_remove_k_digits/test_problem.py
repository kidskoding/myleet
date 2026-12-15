from solution import remove_k_digits


def test_remove_k_digits_normal_case():
    assert remove_k_digits("1432219", 3) == "1219"


def test_remove_k_digits_removes_all_digits():
    assert remove_k_digits("10", 2) == "0"


def test_remove_k_digits_single_digit_remove_zero():
    assert remove_k_digits("9", 0) == "9"


def test_remove_k_digits_strips_leading_zeros():
    assert remove_k_digits("10200", 1) == "200"


def test_large_removes_a_long_peak():
    ones, fives, twos = 50_000, 30_000, 20_000
    num = "1" * ones + "5" * fives + "2" * twos
    assert remove_k_digits(num, fives) == "1" * ones + "2" * twos
