from solution import max_events


def test_max_events_one_per_day():
    assert max_events([[1, 2], [2, 3], [3, 4]]) == 3


def test_max_events_with_duplicate_window():
    assert max_events([[1, 2], [2, 3], [3, 4], [1, 2]]) == 4


def test_max_events_single_event():
    assert max_events([[1, 1]]) == 1


def test_large_crowded_window():
    days = 28_000
    events = [[d, d] for d in range(days + 1, days + 1_001)]
    events += [[1, days] for _ in range(2 * days)]
    assert max_events(events) == days + 1_000
