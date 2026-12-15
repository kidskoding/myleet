from solution import oranges_rotting


def test_oranges_rotting_normal_case():
    assert oranges_rotting([[2, 1, 1], [1, 1, 0], [0, 1, 1]]) == 4


def test_oranges_rotting_impossible():
    assert oranges_rotting([[2, 1, 1], [0, 1, 1], [1, 0, 1]]) == -1


def test_oranges_rotting_no_fresh_oranges():
    assert oranges_rotting([[0, 2]]) == 0


def test_large_snake_of_oranges():
    n = 140
    grid = [[0] * n for _ in range(n)]
    for r in range(0, n, 2):
        grid[r] = [1] * n
    for r in range(1, n, 2):
        grid[r][n - 1 if r % 4 == 1 else 0] = 1
    grid[0][0] = 2
    oranges = (n // 2) * n + n // 2
    assert oranges_rotting(grid) == oranges - 1
