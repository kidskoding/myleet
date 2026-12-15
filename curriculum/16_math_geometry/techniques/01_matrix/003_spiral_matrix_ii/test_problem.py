from solution import generate_matrix


def test_generate_matrix_normal():
    assert generate_matrix(3) == [[1, 2, 3], [8, 9, 4], [7, 6, 5]]


def test_generate_matrix_single():
    assert generate_matrix(1) == [[1]]


def test_generate_matrix_even_size():
    assert generate_matrix(4) == [[1, 2, 3, 4], [12, 13, 14, 5], [11, 16, 15, 6], [10, 9, 8, 7]]
