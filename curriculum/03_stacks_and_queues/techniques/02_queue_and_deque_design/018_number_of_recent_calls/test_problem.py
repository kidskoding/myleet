from solution import RecentCounter


def test_recent_counter_window():
    counter = RecentCounter()

    assert counter.ping(1) == 1
    assert counter.ping(100) == 2
    assert counter.ping(3001) == 3
    assert counter.ping(3002) == 3


def test_recent_counter_all_within_window():
    counter = RecentCounter()

    assert counter.ping(1) == 1
    assert counter.ping(2) == 2
    assert counter.ping(3) == 3


def test_recent_counter_drops_everything_old():
    counter = RecentCounter()
    counter.ping(1)

    assert counter.ping(10000) == 1


def test_large_one_ping_per_millisecond():
    n = 100_000
    counter = RecentCounter()
    counts = [counter.ping(t) for t in range(1, n + 1)]
    assert counts == [min(t, 3001) for t in range(1, n + 1)]
