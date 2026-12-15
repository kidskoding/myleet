import math

from solution import num_distinct


def test_num_distinct_normal():
    assert num_distinct("rabbbit", "rabbit") == 3


def test_num_distinct_no_match():
    assert num_distinct("abc", "d") == 0


def test_num_distinct_empty_target():
    assert num_distinct("abc", "") == 1


def test_num_distinct_target_longer():
    assert num_distinct("ab", "abc") == 0


def test_large_two_letter_blocks():
    s = "a" * 250 + "b" * 250
    assert num_distinct(s, "aabb") == math.comb(250, 2) ** 2
