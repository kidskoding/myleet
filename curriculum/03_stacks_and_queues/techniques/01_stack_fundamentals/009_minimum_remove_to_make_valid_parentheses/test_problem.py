from solution import min_remove_to_make_valid


def test_min_remove_to_make_valid_extra_close():
    assert min_remove_to_make_valid("lee(t(c)o)de)") == "lee(t(c)o)de"


def test_min_remove_to_make_valid_leading_close():
    assert min_remove_to_make_valid("a)b(c)d") == "ab(c)d"


def test_min_remove_to_make_valid_removes_everything():
    assert min_remove_to_make_valid("))((") == ""


def test_large_unmatched_on_both_sides():
    a, b, c = 50_000, 10_000, 50_000
    s = ")" * a + "(x)" * b + "(" * c
    assert min_remove_to_make_valid(s) == "(x)" * b
