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
    m = 99_997
    asteroids = [-3] + [1] * m + [-2] + [5]
    assert asteroid_collision(asteroids) == [-3, -2, 5]
