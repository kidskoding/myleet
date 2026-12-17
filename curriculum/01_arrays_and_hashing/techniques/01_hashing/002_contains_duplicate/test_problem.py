from solution import contains_duplicate


def test_contains_duplicate_true():
    assert contains_duplicate([1, 2, 3, 1]) is True


def test_contains_duplicate_false():
    assert contains_duplicate([1, 2, 3, 4]) is False


def test_contains_duplicate_empty():
    assert contains_duplicate([]) is False


def test_contains_duplicate_single_element():
    assert contains_duplicate([1]) is False


def test_large_repeat_is_the_last_two_values():
    n = 100_000
    nums = list(range(n - 1))
    nums.append(n - 2)
    assert contains_duplicate(nums) is True


SPEED = {"expected": "O(n)", "growth": 1, "max_n": 100_000}


def speed_case(n: int):
    nums = list(range(n))
    return lambda: contains_duplicate(nums)
