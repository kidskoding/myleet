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
    for pattern, left, right in (("abc", 10, 50), ("pqrs", 30_000, 7), ("mn", 3, 40_000)):
        half = pattern * (49_999 // len(pattern))
        s = half + half[::-1]
        s = s[:left] + "x" + s[left:-right] + "y" + s[-right:]
        assert valid_palindrome(s) is False


SPEED = {"expected": "O(n)", "growth": 1, "max_n": 100_000}


def speed_case(n: int):
    half = ("abc" * n)[: (n - 2) // 2]
    s = half + half[::-1]
    a, b = len(half) // 2, len(s) - len(half) // 3
    s = s[:a] + "x" + s[a:b] + "y" + s[b:]
    return lambda: valid_palindrome(s)
