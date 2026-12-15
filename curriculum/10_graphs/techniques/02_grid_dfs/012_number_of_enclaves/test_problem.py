from solution import num_enclaves


def test_num_enclaves_normal_case():
    grid = [[0, 0, 0, 0], [1, 0, 1, 0], [0, 1, 1, 0], [0, 0, 0, 0]]

    assert num_enclaves(grid) == 3


def test_num_enclaves_no_land():
    assert num_enclaves([[0, 0], [0, 0]]) == 0


def test_large_comb_regions_one_enclosed_one_escaping():
    rows, cols = 120, 201
    grid = [[0] * cols for _ in range(rows)]
    for start in (1, 101):
        for c in range(start, start + 99):
            grid[1][c] = 1
        for c in range(start, start + 99, 2):
            for r in range(2, rows - 2):
                grid[r][c] = 1
    grid[rows - 2][199] = 1
    grid[rows - 1][199] = 1
    assert num_enclaves(grid) == 99 + 50 * (rows - 4)
