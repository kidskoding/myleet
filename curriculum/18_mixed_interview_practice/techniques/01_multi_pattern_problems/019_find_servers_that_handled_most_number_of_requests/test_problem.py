from solution import busiest_servers


def test_busiest_servers_single_busiest():
    assert busiest_servers(3, [1, 2, 3, 4, 5], [5, 2, 3, 3, 3]) == [1]


def test_busiest_servers_first_server():
    assert busiest_servers(3, [1, 2, 3, 4], [1, 2, 1, 2]) == [0]


def test_busiest_servers_all_tied():
    assert busiest_servers(3, [1, 2, 3], [10, 12, 11]) == [0, 1, 2]


def test_busiest_servers_request_dropped_when_all_busy():
    assert busiest_servers(1, [1, 2, 3], [5, 1, 1]) == [0]
    assert busiest_servers(2, [1, 2, 3, 4], [10, 10, 1, 1]) == [0, 1]


def test_large_one_server_left_free():
    k, extra = 20_000, 60_000
    arrival = list(range(1, k)) + list(range(k, k + extra))
    load = [10**9] * (k - 1) + [1] * extra
    assert busiest_servers(k, arrival, load) == [k - 1]
