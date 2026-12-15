from solution import valid_palindrome


def test_valid_palindrome_already_palindrome():
    assert valid_palindrome("aba") is True


def test_valid_palindrome_one_deletion():
    assert valid_palindrome("abca") is True


def test_valid_palindrome_needs_two_deletions():
    assert valid_palindrome("abc") is False


def test_valid_palindrome_tries_both_sides_of_the_mismatch():
    assert valid_palindrome("cbbcc") is True
    assert valid_palindrome("ccbbc") is True


def test_large_two_stray_characters_far_apart():
    half = "abc" * 80_000
    s = half + half[::-1]
    s = s[:10] + "x" + s[10:-50] + "y" + s[-50:]
    assert valid_palindrome(s) is False
