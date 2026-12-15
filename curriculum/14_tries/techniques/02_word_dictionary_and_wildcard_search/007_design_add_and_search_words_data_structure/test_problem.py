from solution import WordDictionary


def test_word_dictionary_exact_and_wildcard_search():
    word_dictionary = WordDictionary()
    word_dictionary.add_word("bad")
    word_dictionary.add_word("dad")
    word_dictionary.add_word("mad")

    assert word_dictionary.search("pad") is False
    assert word_dictionary.search("bad") is True
    assert word_dictionary.search(".ad") is True
    assert word_dictionary.search("b..") is True


def test_word_dictionary_search_empty():
    word_dictionary = WordDictionary()
    assert word_dictionary.search("a") is False


def test_word_dictionary_all_wildcards():
    word_dictionary = WordDictionary()
    word_dictionary.add_word("ab")
    assert word_dictionary.search("..") is True
    assert word_dictionary.search("...") is False


def test_large_many_wildcard_searches():
    to_letters = str.maketrans("0123456789", "abcdefghij")
    word_dictionary = WordDictionary()
    words = [f"{i:05d}".translate(to_letters) for i in range(0, 10_000, 2)]
    for word in words:
        word_dictionary.add_word(word)
    found = 0
    for word in words[::2]:
        found += word_dictionary.search(word[:3] + "." + word[4])
        found += word_dictionary.search(word[:3] + "." + chr(ord(word[4]) + 1))
    assert found == len(words) // 2
