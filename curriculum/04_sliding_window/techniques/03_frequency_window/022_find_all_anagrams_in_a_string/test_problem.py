from solution import find_anagrams


def test_find_anagrams_normal():
    assert find_anagrams("cbaebabacd", "abc") == [0, 6]


def test_find_anagrams_no_match():
    assert find_anagrams("abc", "xyz") == []


def test_find_anagrams_p_longer_than_s():
    assert find_anagrams("a", "ab") == []


def test_find_anagrams_full_match():
    assert find_anagrams("ab", "ab") == [0]


def test_large_every_fourth_index_matches():
    for block, length in (("abcd", 14_999), ("wxyz", 15_001)):
        s = block * 7_500
        p = s[:length]
        assert find_anagrams(s, p) == list(range(0, len(s) - len(p) + 1, 4))


SPEED = {"expected": "O(n)", "growth": 1, "max_n": 30_000}


def speed_case(n: int):
    s = "abcd" * (n // 4)
    p = s[: n // 2 - 1]
    return lambda: find_anagrams(s, p)
