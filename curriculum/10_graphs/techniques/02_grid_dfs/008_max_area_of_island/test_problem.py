from solution import max_area_of_island


def test_max_area_of_island_normal_case():
    grid = [
        [0, 0, 1, 0],
        [0, 0, 1, 1],
        [0, 1, 1, 0],
        [0, 1, 0, 0],
    ]

    assert max_area_of_island(grid) == 6


def test_max_area_of_island_no_land():
    assert max_area_of_island([[0, 0], [0, 0]]) == 0


def test_large_comb_shaped_island():
    for rows in range(45, 51):
        for cols in (50, 47):
            grid = [[0] * cols for _ in range(rows)]
            grid[0] = [1] * cols
            for c in range(0, cols, 2):
                for r in range(1, rows - 1):
                    grid[r][c] = 1
            grid[rows - 1][1] = 1
            assert max_area_of_island(grid) == cols + len(range(0, cols, 2)) * (rows - 2)
