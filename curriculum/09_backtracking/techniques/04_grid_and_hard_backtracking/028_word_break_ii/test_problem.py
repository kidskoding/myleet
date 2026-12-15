from solution import word_break


def test_word_break_two_sentences():
    words = ["cat", "cats", "and", "sand", "dog"]
    assert sorted(word_break("catsanddog", words)) == ["cat sand dog", "cats and dog"]


def test_word_break_no_sentence():
    words = ["cats", "dog", "sand", "and", "cat"]
    assert word_break("catsandog", words) == []


def test_large_long_run_with_no_sentence():
    for letter in "abcdefghijklmnopqrstuvwxy":
        words = [letter * length for length in range(1, 11)]
        for last in "yz":
            if last != letter:
                assert word_break(letter * 19 + last, words) == []
