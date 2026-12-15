from solution import multiply


def test_multiply_single_digits():
    assert multiply("2", "3") == "6"


def test_multiply_multi_digit():
    assert multiply("123", "456") == "56088"


def test_multiply_by_zero():
    assert multiply("0", "52") == "0"


def test_large_two_hundred_nines():
    assert multiply("9" * 200, "9" * 200) == "9" * 199 + "8" + "0" * 199 + "1"
