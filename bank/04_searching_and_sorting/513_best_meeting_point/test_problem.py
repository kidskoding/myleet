from solution import min_total_distance


def test_min_total_distance_example():
    assert min_total_distance([[1, 0, 0, 0, 1], [0, 0, 0, 0, 0], [0, 0, 1, 0, 0]]) == 6


def test_min_total_distance_neighbors():
    assert min_total_distance([[1, 1]]) == 1


def test_min_total_distance_single_column():
    assert min_total_distance([[1], [0], [1]]) == 2


def test_min_total_distance_four_corners():
    assert min_total_distance([[1, 0, 1], [0, 0, 0], [1, 0, 1]]) == 8


def test_min_total_distance_cluster_pulls_median():
    assert min_total_distance([[1, 1, 1, 0, 0, 0, 1]]) == 7


def test_large_full_grid():
    size = 200
    grid = [[1] * size for _ in range(size)]
    per_axis = size * sum(abs(r - size // 2) for r in range(size))
    assert min_total_distance(grid) == 2 * per_axis
