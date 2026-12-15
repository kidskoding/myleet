from solution import StreamChecker


def test_stream_checker_matches_suffix():
    stream_checker = StreamChecker(["cd", "f", "kl"])
    results = [stream_checker.query(letter) for letter in "abcdefghijkl"]
    expected = [
        False,
        False,
        False,
        True,
        False,
        True,
        False,
        False,
        False,
        False,
        False,
        True,
    ]
    assert results == expected


def test_stream_checker_single_letter_word():
    stream_checker = StreamChecker(["a"])
    assert stream_checker.query("a") is True
    assert stream_checker.query("b") is False
    assert stream_checker.query("a") is True


def test_large_long_stream_many_words():
    to_letters = str.maketrans("0123456789", "abcdefghij")
    words = [f"{i:05d}".translate(to_letters) for i in range(0, 16_000, 2)]
    stream_checker = StreamChecker(words)
    hits = 0
    for i in range(10_000):
        for letter in "zzzzzz":
            hits += stream_checker.query(letter)
        for letter in words[i % len(words)]:
            hits += stream_checker.query(letter)
    assert hits == 10_000
