from solution import maximum_sum


def test_maximum_sum_deletes_one_negative():
    assert maximum_sum([1, -2, 0, 3]) == 4


def test_maximum_sum_deletion_not_enough():
    assert maximum_sum([1, -2, -2, 3]) == 3


def test_maximum_sum_all_negative():
    assert maximum_sum([-1, -1, -1, -1]) == -1


def test_maximum_sum_deletes_from_the_middle():
    assert maximum_sum([2, 1, -2, -5, -2]) == 3


def test_maximum_sum_single_negative_cannot_be_deleted():
    assert maximum_sum([-7]) == -7


def test_large_delete_the_thin_wall():
    arr = [1] * 30_000 + [-10_000] + [1] * 40_000 + [-10_000] * 5 + [1] * 29_994
    assert maximum_sum(arr) == 70_000


SPEED = {"expected": "O(n)", "growth": 1, "max_n": 100_000}


def speed_case(n: int):
    arr = [1] * n
    arr[n // 3] = -10_000
    arr[2 * n // 3] = -10_000
    return lambda: maximum_sum(arr)
