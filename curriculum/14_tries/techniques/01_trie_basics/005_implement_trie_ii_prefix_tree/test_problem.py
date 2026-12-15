from solution import TrieII


def test_trie_ii_counts_duplicates():
    trie = TrieII()
    trie.insert("apple")
    trie.insert("apple")

    assert trie.count_words_equal_to("apple") == 2
    assert trie.count_words_starting_with("app") == 2


def test_trie_ii_erase_decrements():
    trie = TrieII()
    trie.insert("apple")
    trie.insert("apple")
    trie.erase("apple")

    assert trie.count_words_equal_to("apple") == 1
    assert trie.count_words_starting_with("app") == 1


def test_trie_ii_erase_to_empty():
    trie = TrieII()
    trie.insert("apple")
    trie.erase("apple")

    assert trie.count_words_starting_with("app") == 0


def test_large_many_prefix_counts():
    to_letters = str.maketrans("0123456789", "abcdefghij")
    words = [f"{i:05d}".translate(to_letters) for i in range(15_000)]
    trie = TrieII()
    for word in words:
        trie.insert(word)
    for word in words[::10]:
        trie.erase(word)
    assert sum(trie.count_words_starting_with(word[:4]) for word in words[:13_000]) == 117_000
    assert trie.count_words_starting_with("z") == 0
    assert trie.count_words_equal_to(words[1]) == 1
    assert trie.count_words_equal_to(words[10]) == 0
