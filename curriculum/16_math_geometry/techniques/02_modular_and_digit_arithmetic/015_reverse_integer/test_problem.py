from solution import reverse


def test_reverse_positive():
    assert reverse(123) == 321


def test_reverse_negative():
    assert reverse(-123) == -321


def test_reverse_trailing_zero():
    assert reverse(120) == 21


def test_reverse_overflow_returns_zero():
    assert reverse(1534236469) == 0


def test_reverse_int_min_overflows():
    assert reverse(-2147483648) == 0


def test_reverse_fits_just_below_limit():
    assert reverse(1463847412) == 2147483641
