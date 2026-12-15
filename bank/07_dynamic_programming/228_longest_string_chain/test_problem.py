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


def test_large_nearly_every_subset_of_ten_letters():
    for letters, skip in (("abcdefghij", 0), ("qponmlkjih", 100)):
        fives = [mask for mask in range(1 << 10) if mask.bit_count() == 5]
        dropped = set(fives[skip : skip + 23])
        masks = [mask for mask in range(1, 1 << 10) if mask not in dropped]
        words = ["".join(c for i, c in enumerate(letters) if mask >> i & 1) for mask in masks]
        assert len(words) == 1000
        assert longest_str_chain(words) == 10
