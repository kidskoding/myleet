from solution import count_paths


def test_count_paths_example_square():
    assert count_paths([[1, 1], [3, 4]]) == 8


def test_count_paths_example_column():
    assert count_paths([[1], [2]]) == 3


def test_count_paths_single_cell():
    assert count_paths([[5]]) == 1


def test_count_paths_all_equal():
    assert count_paths([[2, 2], [2, 2]]) == 4


def test_count_paths_increasing_row():
    assert count_paths([[1, 2, 3]]) == 6


def test_count_paths_cycle_of_values():
    assert count_paths([[1, 2], [4, 3]]) == 11


def test_large_diagonal_ramp():
    size = 100
    grid = [[r + c + 1 for c in range(size)] for r in range(size)]
    assert count_paths(grid) == 512360004
