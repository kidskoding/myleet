from solution import is_palindrome


def test_is_palindrome_empty():
    assert is_palindrome("") is True


def test_is_palindrome_single_char():
    assert is_palindrome("a") is True


def test_is_palindrome_alphanumeric_only():
    assert is_palindrome("A man, a plan, a canal: Panama") is True


def test_is_palindrome_not_palindrome():
    assert is_palindrome("race a car") is False


def test_is_palindrome_digits_count_and_differ_from_letters():
    assert is_palindrome("0P") is False


def test_is_palindrome_only_punctuation():
    assert is_palindrome(".,") is True
