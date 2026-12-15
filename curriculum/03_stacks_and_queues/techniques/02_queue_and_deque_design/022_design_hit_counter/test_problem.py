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
    seconds = 75
    counter = HitCounter()
    for k in range(seconds):
        t = 1 + 10 * k
        counter.hit(t)
        counter.hit(t)
        counter.hit(t)
        assert counter.get_hits(t) == 3 * min(k + 1, 30)
