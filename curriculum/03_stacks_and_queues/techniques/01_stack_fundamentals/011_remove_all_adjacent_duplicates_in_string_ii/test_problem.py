from solution import remove_duplicates_ii


def test_remove_duplicates_ii_no_removal():
    assert remove_duplicates_ii("abcd", 2) == "abcd"


def test_remove_duplicates_ii_cascading():
    assert remove_duplicates_ii("deeedbbcccbdaa", 3) == "aa"


def test_remove_duplicates_ii_pairs():
    assert remove_duplicates_ii("pbbcggttciiippooaais", 2) == "ps"


def test_large_cascade_collapses_from_the_middle():
    k = 3
    levels = 33_332
    letters = "abcdefghijklmnopqrstuvw"
    inner_to_outer = (letters * (levels // len(letters) + 1))[:levels]
    left = "".join(c * (k - 1) for c in reversed(inner_to_outer))
    s = "x" + left + inner_to_outer + "y"
    assert remove_duplicates_ii(s, k) == "xy"
