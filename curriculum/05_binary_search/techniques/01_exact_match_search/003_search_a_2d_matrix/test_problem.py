from solution import search_matrix


def test_search_matrix_found():
    matrix = [[1, 3, 5, 7], [10, 11, 16, 20], [23, 30, 34, 60]]
    assert search_matrix(matrix, 3) is True


def test_search_matrix_not_found():
    matrix = [[1, 3, 5, 7], [10, 11, 16, 20], [23, 30, 34, 60]]
    assert search_matrix(matrix, 13) is False


def test_search_matrix_single_cell():
    assert search_matrix([[5]], 5) is True


def test_search_matrix_empty():
    assert search_matrix([], 1) is False


def test_search_matrix_target_in_last_cell():
    matrix = [[1, 3, 5, 7], [10, 11, 16, 20], [23, 30, 34, 60]]
    assert search_matrix(matrix, 60) is True


def test_search_matrix_target_outside_range():
    matrix = [[1, 3, 5, 7], [10, 11, 16, 20], [23, 30, 34, 60]]
    assert search_matrix(matrix, 0) is False
    assert search_matrix(matrix, 61) is False


def test_large_many_searches_in_big_matrix():
    rows, cols = 1000, 1000
    matrix = []
    for r in range(rows):
        row = []
        for step in range(10):
            row += [-10_000 + 20 * r + 2 * step] * (cols // 10)
        matrix.append(row)
    targets = [-10_000 + 20 * (900 + q % 100) + q % 20 for q in range(10_000)]
    results = [search_matrix(matrix, t) for t in targets]
    assert results == [t % 2 == 0 for t in targets]
