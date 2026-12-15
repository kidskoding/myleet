from solution import update_matrix


def test_update_matrix_normal_case():
    assert update_matrix([[0, 0, 0], [0, 1, 0], [0, 0, 0]]) == [
        [0, 0, 0],
        [0, 1, 0],
        [0, 0, 0],
    ]


def test_update_matrix_single_one():
    assert update_matrix([[0, 0, 0], [0, 1, 0], [1, 1, 1]]) == [
        [0, 0, 0],
        [0, 1, 0],
        [1, 2, 1],
    ]


def test_large_single_zero_in_corner():
    n = 100
    mat = [[1] * n for _ in range(n)]
    mat[0][0] = 0
    assert update_matrix(mat) == [[r + c for c in range(n)] for r in range(n)]
