from solution import number_of_subarrays


def test_number_of_subarrays_normal():
    assert number_of_subarrays([1, 1, 2, 1, 1], 3) == 2


def test_number_of_subarrays_no_odds_needed_but_none_present():
    assert number_of_subarrays([2, 4, 6], 1) == 0


def test_number_of_subarrays_normal_two():
    assert number_of_subarrays([2, 2, 2, 1, 2, 2, 1, 2, 2, 2], 2) == 16


def test_number_of_subarrays_single_odd():
    assert number_of_subarrays([1], 1) == 1


def test_large_two_odds_far_apart():
    m = 16_666
    nums = [2] * m + [1] + [2] * m + [1] + [2] * m
    assert number_of_subarrays(nums, 1) == 2 * (m + 1) ** 2


SPEED = {"expected": "O(n)", "growth": 1, "max_n": 50_000}


def speed_case(n: int):
    m = (n - 2) // 3
    nums = [2] * m + [1] + [2] * m + [1] + [2] * m
    return lambda: number_of_subarrays(nums, 1)
