from solution import check_inclusion


def test_check_inclusion_true():
    assert check_inclusion("ab", "eidbaooo") is True


def test_check_inclusion_false():
    assert check_inclusion("ab", "eidboaoo") is False


def test_check_inclusion_match_at_end():
    assert check_inclusion("adc", "dcda") is True


def test_check_inclusion_s1_longer_than_s2():
    assert check_inclusion("abcd", "ab") is False


def test_large_only_the_last_window_matches():
    letters = "abcdefghijklmnopqrstuvwxyz"
    for shift in range(14):
        a, b, c, d, e, f = letters[shift : shift + 6]
        s1 = (a + b + c + d + e) * 1_000
        s2 = (a + b + c + d + f) * 1_000 + (e + d + c + b + a) * 1_000
        assert check_inclusion(s1, s2) is True


SPEED = {"expected": "O(n)", "growth": 1, "max_n": 10_000}


def speed_case(n: int):
    q = n // 10
    s1 = "abcde" * q
    s2 = "abcdf" * q + "edcba" * q
    return lambda: check_inclusion(s1, s2)
