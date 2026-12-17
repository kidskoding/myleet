from solution import find_max_length


def test_find_max_length_pair():
    assert find_max_length([0, 1]) == 2


def test_find_max_length_odd_length():
    assert find_max_length([0, 1, 0]) == 2


def test_find_max_length_no_ones():
    assert find_max_length([0, 0, 0]) == 0


def test_find_max_length_longer():
    assert find_max_length([0, 1, 1, 0, 1, 1, 1, 0]) == 4


def test_large_balanced_run_is_half_the_array():
    n = 100_000
    nums = [0] * (3 * n // 4) + [1] * (n // 4)
    assert find_max_length(nums) == n // 2


SPEED = {"expected": "O(n)", "growth": 1, "max_n": 100_000}


def speed_case(n: int):
    nums = [0] * (3 * n // 4) + [1] * (n // 4)
    return lambda: find_max_length(nums)
