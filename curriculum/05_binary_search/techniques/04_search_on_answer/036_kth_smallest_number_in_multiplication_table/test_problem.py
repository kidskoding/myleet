from solution import find_kth_number


def test_find_kth_number_square_table():
    assert find_kth_number(3, 3, 5) == 3


def test_find_kth_number_last_entry():
    assert find_kth_number(2, 3, 6) == 6


def test_find_kth_number_single_row():
    assert find_kth_number(1, 3, 2) == 2


def test_large_big_table():
    m = n = 10_000
    x = 3_600 * 4_500
    k = sum(min(x // i, n) for i in range(1, m + 1))
    assert find_kth_number(m, n, k) == x
