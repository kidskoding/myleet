from solution import brightest_position


def test_brightest_position_overlap_at_shared_endpoint():
    assert brightest_position([[-3, 2], [1, 2], [3, 3]]) == -1


def test_brightest_position_zero_range_lamp():
    assert brightest_position([[1, 0], [0, 1]]) == 1


def test_brightest_position_single_lamp_leftmost_point():
    assert brightest_position([[1, 2]]) == -1


def test_brightest_position_point_lamp():
    assert brightest_position([[0, 0]]) == 0


def test_brightest_position_disjoint_lamps_tie():
    assert brightest_position([[0, 1], [3, 1]]) == -1


def test_brightest_position_stacked_point_lamps():
    assert brightest_position([[5, 0], [5, 0], [0, 10]]) == 5


def test_large_lamps_share_one_right_end():
    n = 100_000
    lights = [[i, n - i] for i in range(n - 1, -1, -1)]
    assert brightest_position(lights) == n - 2
