from solution import matrix_block_sum


def test_matrix_block_sum_radius_one():
    mat = [[1, 2, 3], [4, 5, 6], [7, 8, 9]]
    assert matrix_block_sum(mat, 1) == [[12, 21, 16], [27, 45, 33], [24, 39, 28]]


def test_matrix_block_sum_radius_covers_everything():
    mat = [[1, 2, 3], [4, 5, 6], [7, 8, 9]]
    assert matrix_block_sum(mat, 2) == [[45, 45, 45], [45, 45, 45], [45, 45, 45]]


def test_matrix_block_sum_single_cell():
    assert matrix_block_sum([[5]], 1) == [[5]]


def test_large_wide_radius_on_constant_grids():
    size = 100
    for k, value in ((50, 1), (100, 100), (70, 37), (55, 2), (99, 64), (60, 9), (80, 50), (65, 3), (90, 77), (75, 11)):
        span = [min(i + k, size - 1) - max(i - k, 0) + 1 for i in range(size)]
        mat = [[value] * size for _ in range(size)]
        expected = [[value * span[r] * span[c] for c in range(size)] for r in range(size)]
        assert matrix_block_sum(mat, k) == expected


SPEED = {"expected": "O(m·n)", "growth": 1, "max_n": 800}


def speed_case(n: int):
    rows = n // 8
    mat = [[(r * 31 + c * 17) % 100 + 1 for c in range(50)] for r in range(rows)]
    return lambda: matrix_block_sum(mat, rows)
