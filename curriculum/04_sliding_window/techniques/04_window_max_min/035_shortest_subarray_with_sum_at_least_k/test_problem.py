from solution import shortest_subarray


def test_shortest_subarray_single():
    assert shortest_subarray([1], 1) == 1


def test_shortest_subarray_impossible():
    assert shortest_subarray([1, 2], 4) == -1


def test_shortest_subarray_with_negative():
    assert shortest_subarray([2, -1, 2], 3) == 3


def test_shortest_subarray_normal():
    assert shortest_subarray([84, -37, 32, 40, 95], 167) == 3


def test_shortest_subarray_negative_breaks_plain_sliding_window():
    assert shortest_subarray([-28, 81, -20, 28, -29], 89) == 3


def test_large_zigzag_prefix_sums():
    # A window that starts and ends on a 2 and holds t twos sums to t + 1.
    assert shortest_subarray([2, -1] * 50_000, 25_000) == 49_997


SPEED = {"expected": "O(n)", "growth": 1, "max_n": 100_000}


def speed_case(n: int):
    nums = [2, -1] * (n // 2)
    return lambda: shortest_subarray(nums, n // 4)
