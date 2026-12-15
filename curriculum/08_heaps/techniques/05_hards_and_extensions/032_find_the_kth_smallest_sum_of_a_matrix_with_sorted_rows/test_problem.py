from solution import kth_smallest_matrix_sum


def test_kth_smallest_matrix_sum_normal():
    assert kth_smallest_matrix_sum([[1, 3, 11], [2, 4, 6]], 5) == 7


def test_kth_smallest_matrix_sum_last():
    assert kth_smallest_matrix_sum([[1, 3, 11], [2, 4, 6]], 9) == 17


def test_large_forty_rows_of_forty():
    size = 40
    mat = [list(range(1, size + 1)), [size * j + 1 for j in range(size)]]
    mat += [[1] + [5_000] * (size - 1) for _ in range(size - 2)]
    assert kth_smallest_matrix_sum(mat, 200) == 199 + size
