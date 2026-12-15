from solution import max_distance


def test_max_distance_normal():
    assert max_distance([1, 2, 3, 4, 7], 3) == 3


def test_max_distance_two_baskets():
    assert max_distance([5, 4, 3, 2, 1, 1000000000], 2) == 999999999


def test_max_distance_ball_in_every_basket():
    assert max_distance([3, 1, 2], 3) == 1


def test_large_middle_ball_limited_by_cluster():
    n = 10_000
    middle = 400_000_001
    inside = [(i * 7_919) % (middle - 2) + 2 for i in range(n - 3)]
    position = inside[: n // 2] + [1_000_000_000, middle, 1] + inside[n // 2 :]
    assert max_distance(position, 3) == middle - 1
