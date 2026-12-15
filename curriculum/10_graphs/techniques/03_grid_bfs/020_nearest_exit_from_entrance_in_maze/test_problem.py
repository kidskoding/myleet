from solution import nearest_exit


def test_nearest_exit_normal_case():
    maze = [["+", "+", ".", "+"], [".", ".", ".", "+"], ["+", "+", "+", "."]]

    assert nearest_exit(maze, [1, 2]) == 1


def test_nearest_exit_no_exit():
    maze = [["+", "+", "+"], [".", ".", "."], ["+", "+", "+"]]

    assert nearest_exit(maze, [1, 0]) == -1


def test_nearest_exit_entrance_on_border_is_not_an_exit():
    assert nearest_exit([[".", "+"]], [0, 0]) == -1


def test_large_open_maze_from_the_middle():
    m, n = 100, 100
    maze = [["."] * n for _ in range(m)]
    assert nearest_exit(maze, [50, 50]) == 49
