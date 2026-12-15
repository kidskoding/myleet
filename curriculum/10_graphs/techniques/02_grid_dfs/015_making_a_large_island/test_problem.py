from solution import largest_island


def test_largest_island_normal_case():
    grid = [[1, 0], [0, 1]]

    assert largest_island(grid) == 3


def test_largest_island_all_land():
    assert largest_island([[1, 1], [1, 1]]) == 4


def test_largest_island_all_water():
    assert largest_island([[0, 0], [0, 0]]) == 1


def test_large_comb_island_with_many_gaps():
    n = 150
    grid = [[0] * n for _ in range(n)]
    grid[0] = [1] * n
    for c in range(0, n, 2):
        for r in range(1, n - 1):
            grid[r][c] = 1
    area = n + (n // 2) * (n - 2)
    assert largest_island(grid) == area + 1
