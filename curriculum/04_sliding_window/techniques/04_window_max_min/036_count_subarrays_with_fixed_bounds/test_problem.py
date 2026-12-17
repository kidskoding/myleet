from solution import count_subarrays


def test_count_subarrays_normal():
    assert count_subarrays([1, 3, 5, 2, 7, 5], 1, 5) == 2


def test_count_subarrays_all_equal():
    assert count_subarrays([1, 1, 1, 1], 1, 1) == 10


def test_large_two_segments_split_by_an_out_of_range_value():
    m = 19_999
    first = [3] * m + [1] + [3] * m + [5] + [3] * m
    second = [3] * m + [5] + [1] + [3] * m
    nums = first + [9] + second
    assert count_subarrays(nums, 1, 5) == 2 * (m + 1) ** 2


SPEED = {"expected": "O(n)", "growth": 1, "max_n": 100_000}


def speed_case(n: int):
    m = (n - 2) // 3
    nums = [3] * m + [1] + [3] * m + [5] + [3] * m
    return lambda: count_subarrays(nums, 1, 5)
