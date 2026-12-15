from solution import remove_duplicates


def test_remove_duplicates_normal():
    assert remove_duplicates("abbaca") == "ca"


def test_remove_duplicates_inner_pair():
    assert remove_duplicates("azxxzy") == "ay"


def test_remove_duplicates_nothing_to_remove():
    assert remove_duplicates("a") == "a"


def test_large_cascade_collapses_from_the_middle():
    half = "ab" * 24_999
    s = "x" + half + half[::-1] + "y"
    assert remove_duplicates(s) == "xy"
