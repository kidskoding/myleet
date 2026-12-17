from solution import contains_nearby_duplicate


def test_contains_nearby_duplicate_within_k():
    assert contains_nearby_duplicate([1, 2, 3, 1], 3) is True


def test_contains_nearby_duplicate_outside_k():
    assert contains_nearby_duplicate([1, 2, 3, 1, 2, 3], 2) is False


def test_contains_nearby_duplicate_adjacent():
    assert contains_nearby_duplicate([1, 0, 1, 1], 1) is True


def test_contains_nearby_duplicate_k_zero():
    assert contains_nearby_duplicate([1, 1], 0) is False


def test_large_every_repeat_just_out_of_reach():
    n, k = 100_000, 25_000
    nums = [i % (k + 1) for i in range(n)]
    assert contains_nearby_duplicate(nums, k) is False


SPEED = {"expected": "O(n)", "growth": 1, "max_n": 100_000}


def speed_case(n: int):
    k = n // 4
    nums = [i % (k + 1) for i in range(n)]
    return lambda: contains_nearby_duplicate(nums, k)
