from solution import solve


def test_solve_surrounds_enclosed_region():
    board = [
        ["X", "X", "X", "X"],
        ["X", "O", "O", "X"],
        ["X", "X", "O", "X"],
        ["X", "O", "X", "X"],
    ]
    expected = [
        ["X", "X", "X", "X"],
        ["X", "X", "X", "X"],
        ["X", "X", "X", "X"],
        ["X", "O", "X", "X"],
    ]

    solve(board)

    assert board == expected


def test_solve_no_enclosed_region():
    board = [["O", "O"], ["O", "O"]]

    solve(board)

    assert board == [["O", "O"], ["O", "O"]]


def test_large_comb_regions_one_enclosed_one_escaping():
    rows, cols = 120, 201
    board = [["X"] * cols for _ in range(rows)]
    for start in (1, 101):
        for c in range(start, start + 99):
            board[1][c] = "O"
        for c in range(start, start + 99, 2):
            for r in range(2, rows - 2):
                board[r][c] = "O"
    board[rows - 2][199] = "O"
    board[rows - 1][199] = "O"
    expected = [[cell if c > 100 else "X" for c, cell in enumerate(row)] for row in board]

    solve(board)

    assert board == expected
