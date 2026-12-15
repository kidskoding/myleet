from solution import cherry_pickup


def test_cherry_pickup_normal():
    assert cherry_pickup([[0, 1, -1], [1, 0, -1], [1, 1, 1]]) == 5


def test_cherry_pickup_blocked():
    assert cherry_pickup([[1, 1, -1], [1, -1, 1], [-1, 1, 1]]) == 0


def test_cherry_pickup_open_grid():
    assert cherry_pickup([[1, 1, 1], [1, 1, 1], [1, 1, 1]]) == 8


def test_cherry_pickup_single_cell():
    assert cherry_pickup([[1]]) == 1


def test_large_wall_in_the_middle():
    n = 20
    grid = [[1] * n for _ in range(n)]
    for r in range(5, 15):
        for c in range(5, 15):
            grid[r][c] = -1
    assert cherry_pickup(grid) == 4 * n - 4
