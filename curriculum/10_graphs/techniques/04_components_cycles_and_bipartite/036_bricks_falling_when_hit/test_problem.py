from solution import hit_bricks


def test_hit_bricks_one_hit():
    assert hit_bricks([[1, 0, 0, 0], [1, 1, 1, 0]], [[1, 0]]) == [2]


def test_hit_bricks_nothing_falls():
    assert hit_bricks([[1, 0, 0, 0], [1, 1, 0, 0]], [[1, 1], [1, 0]]) == [0, 0]


def test_large_comb_hanging_from_one_brick_chipped_then_cut():
    rows, cols = 140, 200
    grid = [[0] * cols for _ in range(rows)]
    grid[0][cols // 2] = 1
    grid[1] = [1] * cols
    for c in range(0, cols, 2):
        for r in range(2, rows):
            grid[r][c] = 1
    hits = []
    expected = []
    for c in range(0, cols, 2):
        hits += [[r, c] for r in range(rows - 1, 29, -1)]
        hits.append([10, c])
        expected += [0] * (rows - 30) + [19]
    assert hit_bricks(grid, hits) == expected
