from solution import reverse_words


def test_reverse_words_normal():
    assert reverse_words("the sky is blue") == "blue is sky the"


def test_reverse_words_strips_extra_spaces():
    assert reverse_words("  hello world  ") == "world hello"


def test_reverse_words_collapses_spaces_between_words():
    assert reverse_words("a good   example") == "example good a"


def test_reverse_words_single_word():
    assert reverse_words("  word ") == "word"
