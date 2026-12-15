from solution import longest_valid_parentheses


def test_longest_valid_parentheses_partial():
    assert longest_valid_parentheses("(()") == 2


def test_longest_valid_parentheses_normal():
    assert longest_valid_parentheses(")()())") == 4


def test_longest_valid_parentheses_empty():
    assert longest_valid_parentheses("") == 0


def test_longest_valid_parentheses_unmatched_open_splits_runs():
    assert longest_valid_parentheses("()(()") == 2


def test_large_long_unmatched_prefix():
    s = "()" * 1_000 + ")" + "(" * 50_000 + "()" * 25_000
    assert longest_valid_parentheses(s) == 50_000
