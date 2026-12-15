from solution import car_fleet


def test_car_fleet_normal():
    assert car_fleet(12, [10, 8, 0, 5, 3], [2, 4, 1, 1, 3]) == 3


def test_car_fleet_single_car():
    assert car_fleet(10, [3], [3]) == 1


def test_car_fleet_all_merge():
    assert car_fleet(100, [0, 2, 4], [4, 2, 1]) == 1


def test_car_fleet_meeting_exactly_at_target_is_one_fleet():
    assert car_fleet(10, [0, 5], [2, 1]) == 1


def test_large_pairs_merge():
    n = 100_000
    target = 1_000_000
    position = list(range(n - 1, -1, -1))
    speed = [1 if p % 2 else 2 for p in position]
    assert car_fleet(target, position, speed) == n // 2
