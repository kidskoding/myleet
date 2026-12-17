from solution import max_sub_array_len


def test_max_sub_array_len_normal():
    assert max_sub_array_len([1, -1, 5, -2, 3], 3) == 4


def test_max_sub_array_len_negatives():
    assert max_sub_array_len([-2, -1, 2, 1], 1) == 2


def test_max_sub_array_len_no_match():
    assert max_sub_array_len([1, 2, 3], 10) == 0


def test_large_answer_is_the_first_half():
    n = 100_000
    nums = [1] * (n // 2) + [-1] * (n // 2)
    assert max_sub_array_len(nums, n // 2) == n // 2


SPEED = {"expected": "O(n)", "growth": 1, "max_n": 100_000}


def speed_case(n: int):
    nums = [1] * (n // 2) + [-1] * (n // 2)
    return lambda: max_sub_array_len(nums, n // 2)
