from solution import get_skyline


def test_get_skyline_normal():
    buildings = [[2, 9, 10], [3, 7, 15], [5, 12, 12], [15, 20, 10], [19, 24, 8]]
    assert get_skyline(buildings) == [
        [2, 10],
        [3, 15],
        [7, 12],
        [12, 0],
        [15, 10],
        [20, 8],
        [24, 0],
    ]


def test_get_skyline_single_building():
    assert get_skyline([[0, 2, 3]]) == [[0, 3], [2, 0]]


def test_get_skyline_nested_building():
    assert get_skyline([[0, 10, 5], [2, 4, 3]]) == [[0, 5], [10, 0]]


def test_large_rising_then_falling_steps():
    m = 5_000
    for scale in (30_000, 7):
        offset = (2 * m + 5) * scale
        buildings = [[2 * i * scale, (2 * i + 3) * scale, i + 1] for i in range(m)]
        buildings += [[offset + 2 * j * scale, offset + (2 * j + 3) * scale, m - j] for j in range(m)]
        expected = [[2 * i * scale, i + 1] for i in range(m)]
        expected.append([(2 * m + 1) * scale, 0])
        expected.append([offset, m])
        expected += [[offset + (2 * j + 1) * scale, m - j] for j in range(1, m)]
        expected.append([offset + (2 * m + 1) * scale, 0])
        assert get_skyline(buildings) == expected
