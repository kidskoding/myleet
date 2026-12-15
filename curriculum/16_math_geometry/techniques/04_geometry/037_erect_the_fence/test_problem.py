from solution import outer_trees


def test_outer_trees_normal():
    trees = [[1, 1], [2, 2], [2, 0], [2, 4], [3, 3], [4, 2]]
    result = outer_trees(trees)

    assert sorted(result) == sorted([[1, 1], [2, 0], [2, 4], [3, 3], [4, 2]])


def test_outer_trees_collinear():
    result = outer_trees([[1, 2], [2, 2], [4, 2]])

    assert sorted(result) == sorted([[1, 2], [2, 2], [4, 2]])


def test_large_full_grid_keeps_collinear_edges():
    trees = [[x, y] for x in range(10, 60) for y in range(20, 80)]
    expected = [[x, y] for x, y in trees if x in (10, 59) or y in (20, 79)]
    assert sorted(outer_trees(trees)) == sorted(expected)
