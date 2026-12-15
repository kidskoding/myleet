from solution import NumMatrix


def test_num_matrix_sum_region_normal():
    matrix = [
        [3, 0, 1, 4, 2],
        [5, 6, 3, 2, 1],
        [1, 2, 0, 1, 5],
        [4, 1, 0, 1, 7],
        [1, 0, 3, 0, 5],
    ]
    num_matrix = NumMatrix(matrix)
    assert num_matrix.sum_region(2, 1, 4, 3) == 8
    assert num_matrix.sum_region(1, 1, 2, 2) == 11
    assert num_matrix.sum_region(1, 2, 2, 4) == 12


def test_num_matrix_sum_region_single_cell():
    num_matrix = NumMatrix([[5]])
    assert num_matrix.sum_region(0, 0, 0, 0) == 5


def test_large_many_wide_regions():
    size = 300
    num_matrix = NumMatrix([[r - c for c in range(size)] for r in range(size)])
    queries = [(i % 20, i % 30, size - 1 - i % 25, size - 1 - i % 15) for i in range(80_000)]
    results = [num_matrix.sum_region(*query) for query in queries]
    expected = [(r2 - r1 + 1) * (c2 - c1 + 1) * (r1 + r2 - c1 - c2) // 2 for r1, c1, r2, c2 in queries]
    assert results == expected
