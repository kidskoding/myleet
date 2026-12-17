from solution import max_vowels


def test_max_vowels_normal():
    assert max_vowels("abciiidef", 3) == 3


def test_max_vowels_all_vowels():
    assert max_vowels("aeiou", 2) == 2


def test_max_vowels_spread_out():
    assert max_vowels("leetcode", 3) == 2


def test_max_vowels_no_vowels():
    assert max_vowels("bcdfg", 2) == 0


def test_max_vowels_best_window_at_the_end():
    assert max_vowels("bcdaeiou", 4) == 4


def test_large_vowel_block_in_the_middle():
    s = "z" * 30_000 + "aeiou" * 8_000 + "zu" * 15_000
    assert max_vowels(s, 50_000) == 45_000


SPEED = {"expected": "O(n)", "growth": 1, "max_n": 100_000}


def speed_case(n: int):
    s = "".join("aeiouxyz"[(i * 5) % 8] for i in range(n))
    return lambda: max_vowels(s, n // 2)
