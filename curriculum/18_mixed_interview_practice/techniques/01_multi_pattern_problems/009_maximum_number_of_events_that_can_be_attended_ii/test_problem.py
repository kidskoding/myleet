from solution import max_value


def test_max_value_two_events():
    assert max_value([[1, 2, 4], [3, 4, 3], [2, 3, 1]], 2) == 7


def test_max_value_one_big_event_wins():
    assert max_value([[1, 2, 4], [3, 4, 3], [2, 3, 10]], 2) == 10


def test_max_value_touching_events_conflict():
    assert max_value([[1, 1, 1], [2, 2, 2], [3, 3, 3], [4, 4, 4]], 3) == 9
    assert max_value([[1, 2, 5], [2, 3, 5]], 2) == 5


def test_large_overlapping_windows():
    n, length = 500, 100
    events = [[start, start + length - 1, start] for start in range(1, n + 1)]
    assert max_value(events, 50) == 500 + 400 + 300 + 200 + 100
