from solution import calculate


def test_calculate_with_parentheses():
    assert calculate("(1+(4+5+2)-3)+(6+8)") == 23


def test_calculate_simple_addition():
    assert calculate("1 + 1") == 2


def test_calculate_leading_negative():
    assert calculate("-(2+3)") == -5


def test_calculate_minus_before_group_flips_inner_signs():
    assert calculate("2-(5-6)") == 3


def test_calculate_unary_minus_inside_group():
    assert calculate("1-( -2)") == 3
