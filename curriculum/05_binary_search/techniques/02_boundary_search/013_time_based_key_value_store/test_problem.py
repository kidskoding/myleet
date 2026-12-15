from solution import TimeMap


def test_time_map_get_exact_and_earlier_timestamp():
    time_map = TimeMap()
    time_map.set("foo", "bar", 1)
    assert time_map.get("foo", 1) == "bar"
    assert time_map.get("foo", 3) == "bar"


def test_time_map_get_before_first_set():
    time_map = TimeMap()
    time_map.set("foo", "bar", 5)
    assert time_map.get("foo", 2) == ""


def test_time_map_get_latest_before_timestamp():
    time_map = TimeMap()
    time_map.set("foo", "bar", 1)
    time_map.set("foo", "bar2", 4)
    assert time_map.get("foo", 4) == "bar2"
    assert time_map.get("foo", 5) == "bar2"
    assert time_map.get("foo", 3) == "bar"


def test_time_map_get_missing_key():
    time_map = TimeMap()
    assert time_map.get("missing", 1) == ""


def test_time_map_keys_are_independent():
    time_map = TimeMap()
    time_map.set("a", "x", 1)
    time_map.set("b", "y", 2)
    assert time_map.get("a", 5) == "x"
    assert time_map.get("b", 1) == ""


def test_large_gets_inside_long_history():
    n = 50_000
    time_map = TimeMap()
    for i in range(1, n + 1):
        time_map.set("k", f"v{2 * i}", 2 * i)
    stamps = [2 * (n // 4 + q % (n // 2)) + 1 for q in range(50_000)]
    assert [time_map.get("k", t) for t in stamps] == [f"v{t - 1}" for t in stamps]


def test_large_gets_long_after_last_set():
    time_map = TimeMap()
    time_map.set("k", "first", 1)
    time_map.set("k", "second", 3)
    assert all(time_map.get("k", 10_000_000 - q) == "second" for q in range(1_000))
