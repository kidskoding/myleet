from solution import find_duplicate


def test_find_duplicate_normal():
    assert find_duplicate([1, 3, 4, 2, 2]) == 2


def test_find_duplicate_repeat_is_first_value():
    assert find_duplicate([3, 1, 3, 4, 2]) == 3


def test_find_duplicate_every_value_is_the_same():
    assert find_duplicate([2, 2, 2, 2, 2]) == 2


def test_large_repeat_sits_in_the_last_two_slots():
    n = 100_000
    nums = list(range(2, n + 1)) + [1, 1]
    assert find_duplicate(nums) == 1


SPEED = {"expected": "O(n)", "growth": 1, "max_n": 100_000}


def speed_case(n: int):
    nums = list(range(2, n)) + [1, 1]
    return lambda: find_duplicate(nums)
