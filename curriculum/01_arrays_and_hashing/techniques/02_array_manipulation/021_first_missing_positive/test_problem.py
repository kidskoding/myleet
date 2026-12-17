from solution import first_missing_positive


def test_first_missing_positive_normal():
    assert first_missing_positive([3, 4, -1, 1]) == 2


def test_first_missing_positive_all_present():
    assert first_missing_positive([1, 2, 0]) == 3


def test_first_missing_positive_disjoint():
    assert first_missing_positive([7, 8, 9]) == 1


def test_first_missing_positive_empty():
    assert first_missing_positive([]) == 1


def test_first_missing_positive_single_element():
    assert first_missing_positive([1]) == 2


def test_first_missing_positive_duplicates():
    assert first_missing_positive([1, 1, 2, 2]) == 3


def test_large_all_values_present_in_reverse():
    n = 100_000
    assert first_missing_positive(list(range(n, 0, -1))) == n + 1


SPEED = {"expected": "O(n)", "growth": 1, "max_n": 100_000}


def speed_case(n: int):
    nums = list(range(n, 0, -1))
    return lambda: first_missing_positive(nums)
