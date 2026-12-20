from solution import order_of_largest_plus_sign


def test_order_of_largest_plus_sign_example_one():
    assert order_of_largest_plus_sign(5, [[4, 2]]) == 2


def test_order_of_largest_plus_sign_all_mines():
    assert order_of_largest_plus_sign(1, [[0, 0]]) == 0


def test_order_of_largest_plus_sign_center_mine():
    assert order_of_largest_plus_sign(3, [[1, 1]]) == 1
