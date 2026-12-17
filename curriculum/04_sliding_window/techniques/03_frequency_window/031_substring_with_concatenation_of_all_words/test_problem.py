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
    extra = 4_998
    for x, y in ("ab", "ba", "zq"):
        s = (x + y) * (extra // 2) + x + (x + y) * (extra // 2)
        words = [x] * 2_501 + [y] * 2_499
        assert find_substring(s, words) == list(range(0, extra, 2))


SPEED = {"expected": "O(n·w)", "growth": 1, "max_n": 9_997}


def speed_case(n: int):
    half = (n - 1) // 4
    s = "ab" * half + "a" + "ab" * half
    words = ["a"] * (half + 2) + ["b"] * half
    return lambda: find_substring(s, words)
