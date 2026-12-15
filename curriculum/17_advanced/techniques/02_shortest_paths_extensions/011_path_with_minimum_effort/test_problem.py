from solution import minimum_effort_path


def test_minimum_effort_path_normal():
    assert minimum_effort_path([[1, 2, 2], [3, 8, 2], [5, 3, 5]]) == 2


def test_minimum_effort_path_gentler_route():
    assert minimum_effort_path([[1, 2, 3], [3, 8, 4], [5, 3, 5]]) == 1


def test_minimum_effort_path_single_cell():
    assert minimum_effort_path([[7]]) == 0


def test_large_flat_field_with_raised_goal():
    size = 20
    heights = [[0] * size for _ in range(size)]
    heights[-1][-1] = 50
    assert minimum_effort_path(heights) == 50
