from solution import longest_increasing_path


def test_longest_increasing_path_normal():
    assert longest_increasing_path([[9, 9, 4], [6, 6, 8], [2, 1, 1]]) == 4


def test_longest_increasing_path_diagonal_not_allowed():
    assert longest_increasing_path([[3, 4, 5], [3, 2, 6], [2, 2, 1]]) == 4


def test_longest_increasing_path_single_cell():
    assert longest_increasing_path([[1]]) == 1


def test_large_diagonal_ramp():
    n = 100
    matrix = [[r + c for c in range(n)] for r in range(n)]
    assert longest_increasing_path(matrix) == 2 * n - 1
