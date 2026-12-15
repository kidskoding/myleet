from solution import is_rectangle_cover


def test_is_rectangle_cover_exact():
    rectangles = [[1, 1, 3, 3], [3, 1, 4, 2], [3, 2, 4, 4], [1, 3, 2, 4], [2, 3, 3, 4]]
    assert is_rectangle_cover(rectangles) is True


def test_is_rectangle_cover_with_gap():
    rectangles = [[1, 1, 2, 3], [1, 3, 2, 4], [3, 1, 4, 2], [3, 2, 4, 4]]
    assert is_rectangle_cover(rectangles) is False


def test_is_rectangle_cover_overlapping_tiles():
    rectangles = [[1, 1, 3, 3], [3, 1, 4, 2], [1, 3, 2, 4], [2, 2, 4, 4]]
    assert is_rectangle_cover(rectangles) is False


def test_large_grid_of_big_tiles():
    side = 1_400
    tiles = [
        [x * side - 98_000, y * side - 98_000, (x + 1) * side - 98_000, (y + 1) * side - 98_000]
        for x in range(140)
        for y in range(140)
    ]
    assert is_rectangle_cover(tiles) is True
    assert is_rectangle_cover(tiles[:-1]) is False
    assert is_rectangle_cover(tiles[1:]) is False
