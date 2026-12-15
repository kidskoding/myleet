from solution import find_duplicate


def test_find_duplicate_normal():
    assert find_duplicate([1, 3, 4, 2, 2]) == 2


def test_find_duplicate_repeat_is_first_value():
    assert find_duplicate([3, 1, 3, 4, 2]) == 3


def test_find_duplicate_value_repeated_many_times():
    assert find_duplicate([2, 2, 2, 2, 2]) == 2


def test_large_duplicate_at_the_end():
    n = 100_000
    duplicate = 31_415
    nums = [v for v in ((i * 7_919) % n + 1 for i in range(n)) if v != duplicate]
    nums += [duplicate, duplicate]
    assert find_duplicate(nums) == duplicate
