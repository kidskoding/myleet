from solution import Trie


def test_trie_insert_and_search():
    trie = Trie()
    trie.insert("apple")
    assert trie.search("apple") is True
    assert trie.search("app") is False
    assert trie.starts_with("app") is True


def test_trie_search_empty_trie():
    trie = Trie()
    assert trie.search("anything") is False
    assert trie.starts_with("a") is False


def test_trie_multiple_words_share_prefix():
    trie = Trie()
    trie.insert("car")
    trie.insert("cat")
    assert trie.search("car") is True
    assert trie.search("cat") is True
    assert trie.search("ca") is False
    assert trie.starts_with("ca") is True
    assert trie.starts_with("ca t") is False


def test_large_many_prefix_queries():
    n = 15_000
    words = ["".join(chr(97 + int(d)) for d in f"{i:05d}") for i in range(n)]
    trie = Trie()
    for word in words:
        trie.insert(word)
    assert sum(trie.starts_with("c" + word[1:4]) for word in words[:13_000]) == 0
    assert sum(trie.starts_with(word[:3]) for word in words[::10]) == n // 10
    assert trie.search(words[-1]) is True
    assert trie.search(words[-1][:4]) is False
