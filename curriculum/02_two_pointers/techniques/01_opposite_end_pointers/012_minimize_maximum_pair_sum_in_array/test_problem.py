from solution import min_pair_sum


def test_min_pair_sum_four_elements():
    assert min_pair_sum([3, 5, 2, 3]) == 7


def test_min_pair_sum_six_elements():
    assert min_pair_sum([3, 5, 4, 2, 4, 6]) == 8


def test_large_interleaved_range():
    n = 100_000
    nums = list(range(1, n + 1, 2)) + list(range(n, 0, -2))
    assert min_pair_sum(nums) == n + 1


SPEED = {"expected": "O(n log n)", "growth": 1, "max_n": 100_000}


def speed_case(n: int):
    nums = [(i * 7_919) % 100_000 + 1 for i in range(n - n % 2)]
    return lambda: min_pair_sum(nums)
