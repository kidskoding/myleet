from solution import calculate_ii


def test_calculate_ii_mixed_precedence():
    assert calculate_ii("3+2*2") == 7


def test_calculate_ii_division_truncates():
    assert calculate_ii(" 3/2 ") == 1


def test_calculate_ii_single_number():
    assert calculate_ii("42") == 42


def test_calculate_ii_division_after_subtraction_truncates_toward_zero():
    assert calculate_ii("14-3/2") == 13


def test_calculate_ii_multiplication_after_subtraction():
    assert calculate_ii(" 1 - 2*3 + 10 / 3 ") == -2
