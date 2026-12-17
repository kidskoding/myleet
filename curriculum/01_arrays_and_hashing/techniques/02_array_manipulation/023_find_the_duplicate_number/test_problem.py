from solution import find_duplicate


def test_find_duplicate_normal():
    assert find_duplicate([1, 3, 4, 2, 2]) == 2


def test_find_duplicate_repeat_is_first_value():
    assert find_duplicate([3, 1, 3, 4, 2]) == 3


def test_find_duplicate_two_elements():
    assert find_duplicate([1, 1]) == 1


def test_find_duplicate_all_same():
    assert find_duplicate([2, 2, 2, 2, 2]) == 2


def test_large_repeat_is_the_last_value():
    n = 100_000
    nums = list(range(1, n + 1))
    nums.append(n)
    assert find_duplicate(nums) == n


SPEED = {"expected": "O(n)", "growth": 1, "max_n": 100_001}


def speed_case(n: int):
    nums = list(range(1, n))
    nums.append(n - 1)
    return lambda: find_duplicate(nums)
