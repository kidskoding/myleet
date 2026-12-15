from solution import min_cost


def test_min_cost_normal_case():
    grid = [[1, 1, 1, 1], [2, 2, 2, 2], [1, 1, 1, 1], [2, 2, 2, 2]]

    assert min_cost(grid) == 3


def test_min_cost_no_changes_needed():
    assert min_cost([[1, 1], [1, 1]]) == 0


def test_min_cost_arrows_already_reach_the_corner():
    assert min_cost([[1, 3], [2, 2]]) == 0


def test_large_zigzag_arrows_with_one_wrong_sign():
    m, n = 101, 100
    grid = [[1] * n if r % 2 == 0 else [2] * n for r in range(m)]
    for r in range(m - 1):
        grid[r][n - 1 if r % 2 == 0 else 0] = 3
    grid[m // 2][n // 2] = 4
    assert min_cost(grid) == 1
