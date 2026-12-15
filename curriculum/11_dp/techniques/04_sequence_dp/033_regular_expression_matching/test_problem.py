from solution import is_match_regex


def test_is_match_regex_star():
    assert is_match_regex("aa", "a*") is True


def test_is_match_regex_dot():
    assert is_match_regex("ab", ".*") is True


def test_is_match_regex_false():
    assert is_match_regex("mississippi", "mis*is*p*.") is False


def test_is_match_regex_star_matches_zero():
    assert is_match_regex("aab", "c*a*b") is True


def test_large_many_stars_then_mismatch():
    assert is_match_regex("a" * 40, "a*" * 20 + "b") is False
