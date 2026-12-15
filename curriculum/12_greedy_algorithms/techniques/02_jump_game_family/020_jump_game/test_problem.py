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
    n = 100_000
    nums = [n - 2 - i for i in range(n - 1)] + [0]
    assert can_jump(nums) is False
