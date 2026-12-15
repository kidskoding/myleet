from solution import HitCounter


def test_hit_counter_counts_within_the_window():
    counter = HitCounter()
    counter.hit(1)
    counter.hit(2)
    counter.hit(3)

    assert counter.get_hits(4) == 3


def test_hit_counter_evicts_old_hits():
    counter = HitCounter()
    counter.hit(1)
    counter.hit(2)
    counter.hit(3)
    counter.hit(300)

    assert counter.get_hits(300) == 4
    assert counter.get_hits(301) == 3


def test_hit_counter_window_fully_expired():
    counter = HitCounter()
    counter.hit(1)

    assert counter.get_hits(601) == 0


def test_large_many_hits_per_second():
    seconds = 30_000
    counter = HitCounter()
    for t in range(1, seconds + 1):
        counter.hit(t)
        counter.hit(t)
        counter.hit(t)
        assert counter.get_hits(t) == 3 * min(t, 300)
