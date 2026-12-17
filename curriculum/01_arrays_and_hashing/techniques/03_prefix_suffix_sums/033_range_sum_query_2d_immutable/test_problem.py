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
    size = 200
    queries = [(i % 20, i % 30, size - 1 - i % 25, size - 1 - i % 15) for i in range(10_000)]
    for scale in (1, -1, 7, -20, 50):
        num_matrix = NumMatrix([[scale * (r - c) for c in range(size)] for r in range(size)])
        results = [num_matrix.sum_region(*query) for query in queries]
        expected = [scale * (r2 - r1 + 1) * (c2 - c1 + 1) * (r1 + r2 - c1 - c2) // 2 for r1, c1, r2, c2 in queries]
        assert results == expected


SPEED = {"expected": "O(1) per query", "growth": 1, "max_n": 1_600}


def speed_case(n: int):
    rows = n // 8
    matrix = [[(r * 7 + c * 3) % 201 - 100 for c in range(20)] for r in range(rows)]
    queries = [(i % 2, i % 5, rows - 1 - i % 2, 19 - i % 7) for i in range(50 * rows)]

    def run():
        num_matrix = NumMatrix(matrix)
        for query in queries:
            num_matrix.sum_region(*query)

    return run
