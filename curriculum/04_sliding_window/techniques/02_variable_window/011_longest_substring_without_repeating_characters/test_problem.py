from solution import length_of_longest_substring


def test_length_of_longest_substring_empty():
    assert length_of_longest_substring("") == 0


def test_length_of_longest_substring_single():
    assert length_of_longest_substring("a") == 1


def test_length_of_longest_substring_normal():
    assert length_of_longest_substring("abcabcbb") == 3


def test_length_of_longest_substring_all_repeats():
    assert length_of_longest_substring("bbbbb") == 1


def test_length_of_longest_substring_left_never_moves_back():
    assert length_of_longest_substring("abba") == 2


def test_large_every_printable_character_once():
    printable = "".join(chr(c) for c in range(32, 127))
    s = "ab" * 12_000 + printable + "ab" * 12_952
    assert length_of_longest_substring(s) == len(printable)


SPEED = {"expected": "O(n)", "growth": 1, "max_n": 50_000}


def speed_case(n: int):
    s = "".join(chr(32 + (i * 7) % 95) for i in range(n))
    return lambda: length_of_longest_substring(s)
