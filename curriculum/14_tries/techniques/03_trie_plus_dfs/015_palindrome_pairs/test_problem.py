from solution import palindrome_pairs


def test_palindrome_pairs_normal():
    words = ["abcd", "dcba", "lls", "s", "sssll"]
    result = palindrome_pairs(words)
    expected_pairs = {(0, 1), (1, 0), (2, 4), (3, 2)}
    assert {tuple(pair) for pair in result} == expected_pairs


def test_palindrome_pairs_no_matches():
    assert palindrome_pairs(["abc", "def"]) == []


def test_palindrome_pairs_empty_string_pairs_with_palindromes():
    words = ["bat", "tab", "cat", ""]
    result = palindrome_pairs(words)
    expected_pairs = {(0, 1), (1, 0)}
    assert {tuple(pair) for pair in result} == expected_pairs


def test_large_many_words_few_pairs():
    to_letters = str.maketrans("0123456789", "abcdefghij")
    for first, start in (("k", 0), ("m", 50_000), ("q", 70_000)):
        words = [first + f"{i:05d}".translate(to_letters) for i in range(start, start + 4_997)]
        n = len(words)
        words += ["lls", "s", "sssll"]
        result = palindrome_pairs(words)
        assert {tuple(pair) for pair in result} == {(n, n + 2), (n + 1, n)}
