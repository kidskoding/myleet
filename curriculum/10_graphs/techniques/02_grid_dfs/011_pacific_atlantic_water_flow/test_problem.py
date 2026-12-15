from solution import pacific_atlantic


def test_pacific_atlantic_normal_case():
    heights = [
        [1, 2, 2, 3, 5],
        [3, 2, 3, 4, 4],
        [2, 4, 5, 3, 1],
        [6, 7, 1, 4, 5],
        [5, 1, 1, 2, 4],
    ]

    result = pacific_atlantic(heights)

    assert sorted(result) == sorted([[0, 4], [1, 3], [1, 4], [2, 2], [3, 0], [3, 1], [4, 0]])


def test_pacific_atlantic_single_cell():
    assert pacific_atlantic([[1]]) == [[0, 0]]


def test_large_basin_drains_nowhere():
    n = 200
    heights = [[1] * n for _ in range(n)]
    for r in range(n):
        for c in range(n):
            if min(r, c, n - 1 - r, n - 1 - c) < 2:
                heights[r][c] = 2 + (r + c) % 2

    result = pacific_atlantic(heights)

    assert sorted(result) == [[0, n - 1], [1, n - 2], [n - 2, 1], [n - 1, 0]]
