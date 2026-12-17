from solution import num_subarray_bounded_max


def test_num_subarray_bounded_max_normal():
    assert num_subarray_bounded_max([2, 1, 4, 3], 2, 3) == 3


def test_num_subarray_bounded_max_wider_range():
    assert num_subarray_bounded_max([2, 9, 2, 5, 6], 2, 8) == 7


def test_large_alternating_in_and_below_range():
    n = 65_000
    nums = [3 if i % 2 == 0 else 1 for i in range(n)]
    assert num_subarray_bounded_max(nums, 2, 3) == n * (n + 1) // 2 - n // 2


SPEED = {"expected": "O(n)", "growth": 1, "max_n": 65_000}


def speed_case(n: int):
    nums = [3 if i % 2 == 0 else 1 for i in range(n)]
    return lambda: num_subarray_bounded_max(nums, 2, 3)
