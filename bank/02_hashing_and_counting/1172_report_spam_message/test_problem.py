from solution import report_spam


def test_report_spam_two_matches():
    assert report_spam(["hello", "world", "leetcode"], ["world", "hello"]) is True


def test_report_spam_one_match():
    assert report_spam(["hello", "programming", "fun"], ["world", "programming", "leetcode"]) is False


def test_report_spam_repeated_word_counts_twice():
    assert report_spam(["spam", "spam"], ["spam"]) is True


def test_report_spam_single_word():
    assert report_spam(["x"], ["x"]) is False


def test_report_spam_no_matches():
    assert report_spam(["a", "b", "c"], ["d", "e"]) is False


def test_large_single_banned_word_at_the_end():
    n = 100_000

    def word(prefix: str, i: int) -> str:
        letters = [prefix]
        for _ in range(4):
            i, r = divmod(i, 26)
            letters.append(chr(ord("a") + r))
        return "".join(letters)

    message = [word("m", i) for i in range(n)]
    banned_words = [word("b", i) for i in range(n - 1)] + [word("m", n - 1)]
    assert report_spam(message, banned_words) is False
