from solution import number_of_islands_ii


def test_number_of_islands_ii_sequence():
    result = number_of_islands_ii(3, 3, [[0, 0], [0, 1], [1, 2], [2, 1]])
    assert result == [1, 1, 2, 3]


def test_number_of_islands_ii_no_positions():
    assert number_of_islands_ii(2, 2, []) == []


def test_number_of_islands_ii_merges_component():
    result = number_of_islands_ii(1, 3, [[0, 0], [0, 2], [0, 1]])
    assert result == [1, 2, 1]


def test_number_of_islands_ii_repeated_position():
    assert number_of_islands_ii(1, 2, [[0, 0], [0, 0], [0, 1]]) == [1, 1, 1]


def test_large_stripes_then_bridges():
    rows, cols = 150, 150
    positions = []
    expected = []
    for r in range(0, rows, 2):
        for c in range(cols):
            positions.append([r, c])
            expected.append(r // 2 + 1)
    islands = rows // 2
    for r in range(1, rows, 2):
        if r + 1 < rows:
            islands -= 1
        for c in range(cols):
            positions.append([r, c])
            expected.append(islands)
    assert number_of_islands_ii(rows, cols, positions) == expected
