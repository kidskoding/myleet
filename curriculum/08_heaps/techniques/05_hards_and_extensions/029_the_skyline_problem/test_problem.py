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


def test_get_skyline_adjacent_same_height():
    assert get_skyline([[0, 2, 3], [2, 5, 3]]) == [[0, 3], [5, 0]]


def test_large_nested_buildings_form_a_staircase():
    for n, offset in ((10_000, 0), (6_000, 1_000_000)):
        buildings = [[offset + i, offset + 2 * n - i, i + 1] for i in range(n)]
        expected = [[offset + i, i + 1] for i in range(n)]
        expected += [[offset + 2 * n - i, i] for i in range(n - 1, -1, -1)]
        assert get_skyline(buildings) == expected
