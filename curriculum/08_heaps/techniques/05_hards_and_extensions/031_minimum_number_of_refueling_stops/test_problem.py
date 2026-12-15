from solution import min_refuel_stops


def test_min_refuel_stops_normal():
    assert min_refuel_stops(100, 10, [[10, 60], [20, 30], [30, 30], [60, 40]]) == 2


def test_min_refuel_stops_unreachable():
    assert min_refuel_stops(100, 1, [[10, 100]]) == -1


def test_min_refuel_stops_no_stop_needed():
    assert min_refuel_stops(1, 1, []) == 0


def test_large_many_reachable_stations_pick_the_biggest():
    n = 500
    stations = [[i, i] for i in range(1, n + 1)]
    target = n + sum(range(n - 9, n + 1))
    assert min_refuel_stops(target, n, stations) == 10
