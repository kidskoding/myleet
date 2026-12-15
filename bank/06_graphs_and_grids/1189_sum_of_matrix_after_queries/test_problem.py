from solution import matrix_sum_queries


def test_matrix_sum_queries_example_one():
    assert matrix_sum_queries(3, [[0, 0, 1], [1, 2, 2], [0, 2, 3], [1, 0, 4]]) == 23


def test_matrix_sum_queries_example_two():
    assert matrix_sum_queries(3, [[0, 0, 4], [0, 1, 2], [1, 0, 1], [0, 2, 3], [1, 2, 1]]) == 17


def test_matrix_sum_queries_overwrite_row():
    assert matrix_sum_queries(2, [[0, 0, 5], [0, 0, 1]]) == 2


def test_matrix_sum_queries_single():
    assert matrix_sum_queries(1, [[0, 0, 7]]) == 7


def test_matrix_sum_queries_cols_only():
    assert matrix_sum_queries(2, [[1, 0, 3], [1, 1, 4]]) == 14


def test_large_every_row_then_half_the_columns():
    n, half = 10_000, 5_000
    queries = [[0, i, rep + 1] for rep in range(3) for i in range(n)]
    queries += [[1, j, rep + 4] for rep in range(4) for j in range(half)]
    assert len(queries) == 5 * 10**4
    assert matrix_sum_queries(n, queries) == 7 * n * half + 3 * n * (n - half)
