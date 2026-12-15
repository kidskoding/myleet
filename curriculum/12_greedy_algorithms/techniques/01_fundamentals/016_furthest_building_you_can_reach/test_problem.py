from solution import furthest_building


def test_furthest_building_runs_out_of_bricks():
    assert furthest_building([4, 2, 7, 6, 9, 14, 12], 5, 1) == 4


def test_furthest_building_uses_ladders_on_big_gaps():
    assert furthest_building([4, 12, 2, 7, 3, 18, 20, 3, 19], 10, 2) == 7


def test_large_ladders_on_the_big_climbs():
    heights = [0, 1000, 1001] * 33_332 + [0]
    ladders = 5_000
    reached = 30_000
    bricks = (reached - ladders) * 1000 + reached
    assert furthest_building(heights, bricks, ladders) == 3 * reached
