from solution import WordFilter


def test_word_filter_matches_prefix_and_suffix():
    word_filter = WordFilter(["apple"])

    assert word_filter.f("a", "e") == 0


def test_word_filter_no_match():
    word_filter = WordFilter(["apple"])

    assert word_filter.f("b", "e") == -1


def test_word_filter_returns_largest_index():
    word_filter = WordFilter(["apple", "apply"])

    assert word_filter.f("app", "y") == 1


def test_large_many_queries():
    to_letters = str.maketrans("0123456789", "abcdefghij")
    for first in "ab":
        words = [first + f"{i:04d}".translate(to_letters) for i in range(10_000)]
        word_filter = WordFilter(words)
        assert sum(word_filter.f(first, "z") for _ in range(3_000)) == -3_000
        assert all(word_filter.f(word[:3], word[-2:]) == i for i, word in enumerate(words[:7_000]))
