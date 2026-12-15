from solution import max_distance


def test_max_distance_normal_case():
    assert max_distance([[1, 0, 1], [0, 0, 0], [1, 0, 1]]) == 2


def test_max_distance_all_land():
    assert max_distance([[1, 1], [1, 1]]) == -1


def test_max_distance_all_water():
    assert max_distance([[0, 0], [0, 0]]) == -1


def test_large_land_on_the_left_side():
    n = 100
    for width in (50, 40, 60, 30):
        grid = [[1] * width + [0] * (n - width) for _ in range(n)]
        assert max_distance(grid) == n - width
