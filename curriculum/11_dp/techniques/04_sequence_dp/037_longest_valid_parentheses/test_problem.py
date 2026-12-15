from solution import longest_valid_parentheses


def test_longest_valid_parentheses_partial():
    assert longest_valid_parentheses("(()") == 2


def test_longest_valid_parentheses_normal():
    assert longest_valid_parentheses(")()())") == 4


def test_longest_valid_parentheses_empty():
    assert longest_valid_parentheses("") == 0


def test_longest_valid_parentheses_nested_after_pair():
    assert longest_valid_parentheses("()(())") == 6


def test_large_long_run_between_strays():
    s = ")" + "()" * 50_000 + "(("
    assert longest_valid_parentheses(s) == 100_000
