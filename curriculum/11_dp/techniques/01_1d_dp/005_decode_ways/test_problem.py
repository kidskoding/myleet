from solution import num_decodings


def test_num_decodings_empty():
    assert num_decodings("") == 0


def test_num_decodings_single_digit():
    assert num_decodings("2") == 1


def test_num_decodings_normal():
    assert num_decodings("12") == 2


def test_num_decodings_with_zero():
    assert num_decodings("06") == 0


def test_num_decodings_leading_invalid():
    assert num_decodings("0") == 0


def test_num_decodings_two_digit_limits():
    assert num_decodings("226") == 3
    assert num_decodings("100") == 0


def test_large_independent_blocks():
    s = ("1" * 21 + "0") * 20
    assert num_decodings(s) == 10946**20
