from solution import two_sum


def test_two_sum_normal():
    assert two_sum([2, 7, 11, 15], 9) == [0, 1]


def test_two_sum_middle_pair():
    assert two_sum([3, 2, 4], 6) == [1, 2]


def test_two_sum_duplicate_values():
    assert two_sum([3, 3], 6) == [0, 1]


def test_two_sum_all_negative():
    assert two_sum([-1, -2, -3, -4, -5], -8) == [2, 4]


def test_two_sum_mixed_signs():
    assert two_sum([-3, 4, 3, 90], 0) == [0, 2]


def test_two_sum_no_pair():
    assert two_sum([1, 2, 3], 100) == []


def test_large_pair_at_the_end():
    n = 10_000
    for start, step in ((0, 1), (-(10**9), 100_000), (5, -3), (999_999_999, -100_000), (-7, 2)):
        nums = [start + step * i for i in range(n)]
        assert two_sum(nums, nums[-2] + nums[-1]) == [n - 2, n - 1]


SPEED = {"expected": "O(n)", "growth": 1, "max_n": 10_000}


def speed_case(n: int):
    nums = list(range(n))
    return lambda: two_sum(nums, 2 * n - 3)
