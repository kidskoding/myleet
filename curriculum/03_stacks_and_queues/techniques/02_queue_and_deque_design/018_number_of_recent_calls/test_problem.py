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


def test_large_evenly_spaced_pings():
    n = 10_000
    for start, step in ((1, 1), (10**9 - 3 * (n - 1), 3), (500, 7), (123_456, 1), (2, 2), (999_000_000, 1), (40, 5)):
        counter = RecentCounter()
        counts = [counter.ping(start + step * i) for i in range(n)]
        assert counts == [min(i + 1, 3000 // step + 1) for i in range(n)]
