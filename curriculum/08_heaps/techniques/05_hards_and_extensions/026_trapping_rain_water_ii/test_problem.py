from solution import trap_rain_water


def test_trap_rain_water_normal():
    height_map = [[1, 4, 3, 1, 3, 2], [3, 2, 1, 3, 2, 4], [2, 3, 3, 2, 3, 1]]
    assert trap_rain_water(height_map) == 4


def test_trap_rain_water_deep_basin():
    height_map = [
        [3, 3, 3, 3, 3],
        [3, 2, 2, 2, 3],
        [3, 2, 1, 2, 3],
        [3, 2, 2, 2, 3],
        [3, 3, 3, 3, 3],
    ]
    assert trap_rain_water(height_map) == 10


def test_large_winding_corridor_drains_through_one_low_gap():
    size = 199
    height_map = [[10] * size for _ in range(size)]
    for r in range(1, size - 1, 2):
        for c in range(1, size - 1):
            height_map[r][c] = 0
    for r in range(2, size - 2, 2):
        height_map[r][size - 2 if r % 4 == 2 else 1] = 0
    height_map[size - 1][1 if size % 4 == 3 else size - 2] = 1
    corridor = sum(row.count(0) for row in height_map)
    assert trap_rain_water(height_map) == corridor
