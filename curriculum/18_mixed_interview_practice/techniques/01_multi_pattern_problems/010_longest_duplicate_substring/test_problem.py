import random

from solution import longest_dup_substring


def test_longest_dup_substring_normal():
    assert longest_dup_substring("banana") == "ana"


def test_longest_dup_substring_none():
    assert longest_dup_substring("abcd") == ""


def test_longest_dup_substring_overlapping_repeat():
    assert longest_dup_substring("aaaa") == "aaa"


def test_large_planted_repeat():
    rng = random.Random(10)
    text = "".join(rng.choices("abcdefghijklmnopqrstuvwxy", k=20_000))
    planted = text[7_000:7_060]
    assert longest_dup_substring(text + "z" + planted) == planted
