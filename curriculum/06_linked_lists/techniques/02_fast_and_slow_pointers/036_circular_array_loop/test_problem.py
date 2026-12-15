from solution import circular_array_loop


def test_circular_array_loop_forward_cycle():
    assert circular_array_loop([2, -1, 1, 2, 2])


def test_circular_array_loop_no_cycle_self_loop():
    assert not circular_array_loop([-1, 2])


def test_circular_array_loop_mixed_directions():
    assert not circular_array_loop([-2, 1, -1, -2, -2])


def test_circular_array_loop_single_element():
    assert not circular_array_loop([1])


def test_large_long_forward_runs_that_never_close():
    for n, blocker in ((5_000, 4_999), (5_000, 2_500), (4_999, 0), (4_998, 1_234)):
        nums = [1] * n
        nums[blocker] = -1
        assert not circular_array_loop(nums)
