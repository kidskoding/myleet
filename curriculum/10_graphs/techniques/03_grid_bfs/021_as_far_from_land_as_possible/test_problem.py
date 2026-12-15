from solution import max_distance


def test_max_distance_normal_case():
    assert max_distance([[1, 0, 1], [0, 0, 0], [1, 0, 1]]) == 2


def test_max_distance_all_land():
    assert max_distance([[1, 1], [1, 1]]) == -1


def test_max_distance_all_water():
    assert max_distance([[0, 0], [0, 0]]) == -1


def test_large_land_on_the_left_half():
    n = 200
    grid = [[1] * (n // 2) + [0] * (n // 2) for _ in range(n)]
    assert max_distance(grid) == n // 2
