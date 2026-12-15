from solution import min_remove_to_make_valid


def _assert_minimal_valid(s: str, out: str, expected_len: int) -> None:
    depth = 0
    for ch in out:
        if ch == "(":
            depth += 1
        elif ch == ")":
            depth -= 1
            assert depth >= 0
    assert depth == 0
    chars = iter(s)
    assert all(ch in chars for ch in out)
    assert len(out) == expected_len


def test_min_remove_to_make_valid_extra_close():
    s = "lee(t(c)o)de)"
    _assert_minimal_valid(s, min_remove_to_make_valid(s), 12)


def test_min_remove_to_make_valid_leading_close():
    s = "a)b(c)d"
    _assert_minimal_valid(s, min_remove_to_make_valid(s), 6)


def test_min_remove_to_make_valid_removes_everything():
    assert min_remove_to_make_valid("))((") == ""


def test_large_unmatched_on_both_sides():
    a, b, c = 50_000, 10_000, 50_000
    s = ")" * a + "(x)" * b + "(" * c
    assert min_remove_to_make_valid(s) == "(x)" * b
