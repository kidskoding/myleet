from solution import set_zeroes


def test_set_zeroes_normal():
    matrix = [[1, 1, 1], [1, 0, 1], [1, 1, 1]]
    set_zeroes(matrix)
    assert matrix == [[1, 0, 1], [0, 0, 0], [1, 0, 1]]


def test_set_zeroes_single_element():
    matrix = [[0]]
    set_zeroes(matrix)
    assert matrix == [[0]]


def test_set_zeroes_multiple_zeroes():
    matrix = [[0, 1, 2], [3, 4, 5], [0, 6, 7]]
    set_zeroes(matrix)
    assert matrix == [[0, 0, 0], [0, 4, 5], [0, 0, 0]]


def test_set_zeroes_zero_in_first_row_and_last_column():
    matrix = [[0, 1, 2, 0], [3, 4, 5, 2], [1, 3, 1, 5]]
    set_zeroes(matrix)
    assert matrix == [[0, 0, 0, 0], [0, 4, 5, 0], [0, 3, 1, 0]]


def test_set_zeroes_single_row():
    matrix = [[1, 0, 3]]
    set_zeroes(matrix)
    assert matrix == [[0, 0, 0]]


SPEED = {"expected": "O(m·n)", "growth": 2, "max_n": 200}


def speed_case(n: int):
    matrix = [[0 if (i + j) % 3 == 0 else i * n + j + 1 for j in range(n)] for i in range(n)]
    return lambda: set_zeroes(matrix)
