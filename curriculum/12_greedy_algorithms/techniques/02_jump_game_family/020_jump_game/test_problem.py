from solution import can_jump


def test_can_jump_reachable():
    assert can_jump([2, 3, 1, 1, 4]) is True


def test_can_jump_unreachable():
    assert can_jump([3, 2, 1, 0, 4]) is False


def test_can_jump_single_index():
    assert can_jump([0]) is True


def test_can_jump_empty():
    assert can_jump([]) is True


def test_large_every_jump_stops_at_the_zero():
    n = 10_000
    for zero_at in range(n - 12, n - 1):
        nums = [zero_at - i for i in range(zero_at)] + [0] + [1] * (n - 1 - zero_at)
        assert can_jump(nums) is False
