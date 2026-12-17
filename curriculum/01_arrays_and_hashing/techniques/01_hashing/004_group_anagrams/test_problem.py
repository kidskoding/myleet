from itertools import combinations_with_replacement, islice

from solution import group_anagrams


def test_group_anagrams_normal():
    result = group_anagrams(["eat", "tea", "tan", "ate", "nat", "bat"])
    normalized = sorted(sorted(group) for group in result)
    expected = sorted(sorted(group) for group in [["eat", "tea", "ate"], ["tan", "nat"], ["bat"]])
    assert normalized == expected


def test_group_anagrams_empty():
    assert group_anagrams([]) == []


def test_group_anagrams_single_word():
    assert group_anagrams(["abc"]) == [["abc"]]


def test_group_anagrams_empty_string():
    assert group_anagrams([""]) == [[""]]


def test_group_anagrams_identical_words_group_together():
    assert group_anagrams(["a", "a"]) == [["a", "a"]]


def test_group_anagrams_same_letters_different_lengths_do_not_group():
    result = group_anagrams(["ab", "aab"])
    normalized = sorted(sorted(group) for group in result)

    assert normalized == [["aab"], ["ab"]]


def test_large_five_thousand_groups_of_two():
    combos = ["".join(c) for c in islice(combinations_with_replacement("abcdefghijklmnopqrstuvwxyz", 5), 45_000)]
    for start in range(0, 45_000, 5_000):
        words = combos[start : start + 5_000]
        strs = words + [w[::-1] for w in words]
        result = group_anagrams(strs)
        normalized = sorted(sorted(group) for group in result)
        expected = sorted(sorted([w, w[::-1]]) for w in words)
        assert normalized == expected


SPEED = {"expected": "O(n·k log k)", "growth": 1, "max_n": 10_000}


def speed_case(n: int):
    words = ["".join(c) for c in islice(combinations_with_replacement("abcdefghijklmnopqrstuvwxyz", 5), n // 2)]
    strs = words + [w[::-1] for w in words]
    return lambda: group_anagrams(strs)
