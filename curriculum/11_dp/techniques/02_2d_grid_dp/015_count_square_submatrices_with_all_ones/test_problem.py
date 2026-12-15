from solution import count_squares


def test_count_squares_normal():
    assert count_squares([[0, 1, 1, 1], [1, 1, 1, 1], [0, 1, 1, 1]]) == 15


def test_count_squares_no_large_square():
    assert count_squares([[1, 0, 1], [1, 1, 0], [1, 1, 0]]) == 7


def test_count_squares_all_zero():
    assert count_squares([[0, 0], [0, 0]]) == 0


def test_large_all_ones():
    n = 250
    matrix = [[1] * n for _ in range(n)]
    assert count_squares(matrix) == sum(k * k for k in range(1, n + 1))
