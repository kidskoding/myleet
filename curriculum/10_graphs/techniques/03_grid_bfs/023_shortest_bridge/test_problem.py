from solution import shortest_bridge


def test_shortest_bridge_normal_case():
    assert shortest_bridge([[0, 1], [1, 0]]) == 1


def test_shortest_bridge_adjacent_islands_across_gap():
    grid = [[0, 1, 0, 0], [0, 1, 0, 0], [0, 0, 0, 0], [0, 0, 1, 1]]

    assert shortest_bridge(grid) == 2


def test_large_two_interleaved_combs():
    for n in (100, 99, 98, 97):
        for tooth in (47, 45, 40, 35, 30):
            grid = [[0] * n for _ in range(n)]
            grid[0] = [1] * n
            grid[n - 1] = [1] * n
            for c in range(0, n, 2):
                for r in range(1, tooth + 1):
                    grid[r][c] = 1
                    grid[n - 1 - r][c] = 1
            assert shortest_bridge(grid) == n - 2 - 2 * tooth
