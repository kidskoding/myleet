from solution import min_speed_on_time


def test_min_speed_on_time_generous_hour():
    assert min_speed_on_time([1, 3, 2], 6) == 1


def test_min_speed_on_time_fractional_hour():
    assert min_speed_on_time([1, 3, 2], 2.7) == 3


def test_min_speed_on_time_impossible():
    assert min_speed_on_time([1, 3, 2], 1.9) == -1


def test_min_speed_on_time_answer_above_every_distance():
    assert min_speed_on_time([1, 1, 100_000], 2.01) == 10_000_000


def test_large_fast_last_train():
    n = 2_000
    dist = [(i * 7_919) % 100_000 + 1 for i in range(n - 1)] + [100_000]
    assert min_speed_on_time(dist, 1999.03) == 3_333_334
