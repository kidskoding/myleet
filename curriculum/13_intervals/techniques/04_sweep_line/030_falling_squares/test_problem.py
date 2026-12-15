from solution import falling_squares


def test_falling_squares_stacking():
    assert falling_squares([[1, 2], [2, 3], [6, 1]]) == [2, 5, 5]


def test_falling_squares_no_overlap():
    assert falling_squares([[100, 100], [200, 100]]) == [100, 100]


def test_falling_squares_touching_edges_do_not_stack():
    assert falling_squares([[1, 2], [3, 2]]) == [2, 2]


def test_large_tall_wide_tower():
    side = 10**6
    steps = 300
    positions = [[1 + i % 2 * side // 2, side] for i in range(steps)]
    positions += [[10**8, 1] for _ in range(50)]
    expected = [(i + 1) * side for i in range(steps)] + [steps * side] * 50
    assert falling_squares(positions) == expected
