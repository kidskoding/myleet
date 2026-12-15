from solution import longest_str_chain


def test_longest_str_chain_example():
    assert longest_str_chain(["a", "b", "ba", "bca", "bda", "bdca"]) == 4


def test_longest_str_chain_insertions_anywhere():
    assert longest_str_chain(["xbc", "pcxbcf", "xb", "cxbc", "pcxbc"]) == 5


def test_longest_str_chain_no_links():
    assert longest_str_chain(["abcd", "dbqca"]) == 1


def test_longest_str_chain_single():
    assert longest_str_chain(["a"]) == 1


def test_longest_str_chain_branching():
    assert longest_str_chain(["a", "ab", "ac", "abc", "bd"]) == 3


def test_large_every_subset_of_eleven_letters():
    letters = "abcdefghijk"
    words = ["".join(c for i, c in enumerate(letters) if mask >> i & 1) for mask in range(1, 1 << 11)]
    assert longest_str_chain(words) == 11
