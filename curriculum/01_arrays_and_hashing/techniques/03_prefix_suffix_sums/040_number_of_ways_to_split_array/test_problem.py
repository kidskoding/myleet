from solution import ways_to_split_array


def test_ways_to_split_array_normal():
    assert ways_to_split_array([10, 4, -8, 7]) == 2


def test_ways_to_split_array_no_negatives():
    assert ways_to_split_array([2, 3, 1, 0]) == 2


def test_large_all_ones_second_half_of_splits():
    n = 100_000
    assert ways_to_split_array([1] * n) == n // 2


SPEED = {"expected": "O(n)", "growth": 1, "max_n": 100_000}


def speed_case(n: int):
    nums = [1] * n
    return lambda: ways_to_split_array(nums)
