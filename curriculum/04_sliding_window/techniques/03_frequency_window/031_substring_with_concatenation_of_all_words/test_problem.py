from solution import find_substring


def test_find_substring_normal():
    assert find_substring("barfoothefoobarman", ["foo", "bar"]) == [0, 9]


def test_find_substring_no_match():
    words = ["word", "good", "best", "word"]
    assert find_substring("wordgoodgoodgoodbestword", words) == []


def test_find_substring_overlapping_matches():
    words = ["bar", "foo", "the"]
    assert find_substring("barfoofoobarthefoobarman", words) == [6, 9, 12]


def test_large_one_extra_letter_creates_matches():
    extra = 48_000
    s = "ab" * (extra // 2) + "a" + "ab" * (extra // 2)
    words = ["a"] * 2_501 + ["b"] * 2_499
    assert find_substring(s, words) == list(range(extra - 4_998, extra + 1, 2))
