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
    s1 = "abcde" * 8_000
    s2 = "abcdf" * 12_000 + "edcba" * 8_000
    assert check_inclusion(s1, s2) is True
