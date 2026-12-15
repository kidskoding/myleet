import random

from solution import smallest_string_with_swaps


def test_smallest_string_with_swaps_normal():
    assert smallest_string_with_swaps("dcab", [[0, 3], [1, 2]]) == "bacd"


def test_smallest_string_with_swaps_no_pairs():
    assert smallest_string_with_swaps("zyx", []) == "zyx"


def test_smallest_string_with_swaps_full_chain():
    assert smallest_string_with_swaps("dcab", [[0, 3], [1, 2], [0, 2]]) == "abcd"


def test_large_two_tree_components():
    n = 30_000
    rng = random.Random(4)
    s = "".join(rng.choices("abcdefghijklmnopqrstuvwxyz", k=n))
    pairs = [[i, 2 * ((i // 2 - 1) // 2) + i % 2] for i in range(2, n)]
    rng.shuffle(pairs)
    expected = [""] * n
    expected[0::2] = sorted(s[0::2])
    expected[1::2] = sorted(s[1::2])
    assert smallest_string_with_swaps(s, pairs) == "".join(expected)
