from solution import can_reach_end


def test_can_reach_end_reachable():
    assert can_reach_end("011010", 2, 3) is True


def test_can_reach_end_blocked():
    assert can_reach_end("01101110", 2, 3) is False


def test_large_wall_too_wide_to_jump():
    m = 49_999
    s = "0" * m + "1" * 50_000 + "0"
    assert can_reach_end(s, 1, 50_000) is False
