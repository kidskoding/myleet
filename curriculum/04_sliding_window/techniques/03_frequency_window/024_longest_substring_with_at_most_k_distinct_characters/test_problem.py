from solution import length_of_longest_substring_k_distinct


def test_length_of_longest_substring_k_distinct_single():
    assert length_of_longest_substring_k_distinct("a", 1) == 1


def test_length_of_longest_substring_k_distinct_normal():
    assert length_of_longest_substring_k_distinct("eceba", 2) == 3


def test_length_of_longest_substring_k_distinct_zero_k():
    assert length_of_longest_substring_k_distinct("abc", 0) == 0


def test_length_of_longest_substring_k_distinct_k_exceeds_distinct():
    assert length_of_longest_substring_k_distinct("aa", 5) == 2


def test_large_window_straddles_two_blocks():
    s = "abc" * 8_000 + "dcb" * 8_000
    assert length_of_longest_substring_k_distinct(s, 3) == 24_002


SPEED = {"expected": "O(n)", "growth": 1, "max_n": 48_000}


def speed_case(n: int):
    s = "abc" * (n // 6) + "dcb" * (n // 6)
    return lambda: length_of_longest_substring_k_distinct(s, 3)
