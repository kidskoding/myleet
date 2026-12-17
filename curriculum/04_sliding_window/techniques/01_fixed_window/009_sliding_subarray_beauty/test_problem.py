from solution import get_subarray_beauty


def test_get_subarray_beauty_normal():
    assert get_subarray_beauty([1, -1, -3, -2, 3], 3, 2) == [-1, -2, -2]


def test_get_subarray_beauty_first_smallest():
    assert get_subarray_beauty([-3, 1, 2, -3, 0, -3], 2, 1) == [-3, 0, -3, -3, -3]


def test_get_subarray_beauty_all_negative():
    assert get_subarray_beauty([-1, -2, -3, -4, -5], 2, 2) == [-1, -2, -3, -4]


def test_get_subarray_beauty_no_negatives():
    assert get_subarray_beauty([1, 2, 3], 2, 1) == [0, 0]


def test_large_every_window_holds_each_value_equally():
    copies = 250
    k = 101 * copies
    nums = [(i * 37) % 101 - 50 for i in range(2 * k)]
    assert get_subarray_beauty(nums, k, 25 * copies + 1) == [-25] * (k + 1)


SPEED = {"expected": "O(n)", "growth": 1, "max_n": 50_500}


def speed_case(n: int):
    k = n // 2
    nums = [(i * 37) % 101 - 50 for i in range(n)]
    return lambda: get_subarray_beauty(nums, k, k // 4 + 1)
