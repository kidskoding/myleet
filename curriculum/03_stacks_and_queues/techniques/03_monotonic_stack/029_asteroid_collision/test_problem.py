from solution import asteroid_collision


def test_asteroid_collision_normal_case():
    assert asteroid_collision([5, 10, -5]) == [5, 10]


def test_asteroid_collision_all_destroyed():
    assert asteroid_collision([8, -8]) == []


def test_asteroid_collision_single_asteroid():
    assert asteroid_collision([5]) == [5]


def test_asteroid_collision_empty():
    assert asteroid_collision([]) == []


def test_asteroid_collision_left_movers_before_right_movers_never_meet():
    assert asteroid_collision([-2, -1, 1, 2]) == [-2, -1, 1, 2]


def test_large_one_asteroid_destroys_a_long_run():
    m = 9_997
    for a, b, c, d in ((3, 1, 2, 5), (1000, 999, 1000, 1), (7, 5, 6, 1000), (1, 1, 2, 2), (2, 1, 1000, 3), (500, 250, 251, 999)):
        asteroids = [-a] + [b] * m + [-c] + [d]
        assert asteroid_collision(asteroids) == [-a, -c, d]
