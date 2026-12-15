from solution import minimum_effort_path


def test_minimum_effort_path_normal_case():
    heights = [[1, 2, 2], [3, 8, 2], [5, 3, 5]]

    assert minimum_effort_path(heights) == 2


def test_minimum_effort_path_single_cell():
    assert minimum_effort_path([[5]]) == 0


def test_large_flat_two_lane_road_between_cliffs():
    n, cliff = 60, 1_000_000
    heights = [[cliff] * n for _ in range(n)]
    for r in range(2):
        heights[r] = [0] * n
    for r in range(2, n - 1):
        heights[r][n - 2] = heights[r][n - 1] = 0
    heights[n - 1][n - 1] = 5
    assert minimum_effort_path(heights) == 5
