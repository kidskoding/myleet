from solution import minimum_obstacles


def test_minimum_obstacles_normal_case():
    grid = [[0, 1, 1], [1, 1, 0], [1, 1, 0]]

    assert minimum_obstacles(grid) == 2


def test_minimum_obstacles_no_obstacles():
    assert minimum_obstacles([[0, 0], [0, 0]]) == 0


def test_large_winding_road_through_walls():
    m, n = 151, 150
    grid = [[0] * n if r % 2 == 0 else [1] * n for r in range(m)]
    for r in range(1, m, 2):
        grid[r][n - 1 if r % 4 == 1 else 0] = 0
    grid[0][1] = 1
    assert minimum_obstacles(grid) == 1
