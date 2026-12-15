from solution import get_skyline


def test_get_skyline_single_building():
    assert get_skyline([[0, 2, 3]]) == [[0, 3], [2, 0]]


def test_get_skyline_overlapping_buildings():
    buildings = [[2, 9, 10], [3, 7, 15], [5, 12, 12], [15, 20, 10], [19, 24, 8]]
    expected = [
        [2, 10],
        [3, 15],
        [7, 12],
        [12, 0],
        [15, 10],
        [20, 8],
        [24, 0],
    ]
    assert get_skyline(buildings) == expected


def test_get_skyline_empty():
    assert get_skyline([]) == []


def test_get_skyline_equal_heights_merge():
    assert get_skyline([[0, 2, 3], [2, 5, 3]]) == [[0, 3], [5, 0]]


def test_large_staggered_mountain():
    for n in (10_000, 9_000):
        half = n // 2
        heights = [i + 2 for i in range(half)] + [n - i for i in range(half, n)]
        buildings = [[2 * i, 2 * i + 3, heights[i]] for i in range(n)]
        expected = [[2 * i, heights[i]] for i in range(half)]
        expected += [[2 * i + 1, heights[i]] for i in range(half, n)]
        expected.append([2 * n + 1, 0])
        assert get_skyline(buildings) == expected
