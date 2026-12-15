import math

from solution import unique_paths_with_obstacles


def test_unique_paths_with_obstacles_no_obstacle():
    assert unique_paths_with_obstacles([[0, 0], [0, 0]]) == 2


def test_unique_paths_with_obstacles_normal():
    grid = [[0, 0, 0], [0, 1, 0], [0, 0, 0]]
    assert unique_paths_with_obstacles(grid) == 2


def test_unique_paths_with_obstacles_start_blocked():
    assert unique_paths_with_obstacles([[1, 0]]) == 0


def test_unique_paths_with_obstacles_end_blocked():
    assert unique_paths_with_obstacles([[0, 0], [0, 1]]) == 0


def test_large_open_block_then_corridor():
    n = 100
    grid = [[1] * n for _ in range(n)]
    for r in range(17):
        for c in range(18):
            grid[r][c] = 0
    for r in range(16, n):
        grid[r][17] = 0
    for c in range(17, n):
        grid[n - 1][c] = 0
    assert unique_paths_with_obstacles(grid) == math.comb(33, 16)
