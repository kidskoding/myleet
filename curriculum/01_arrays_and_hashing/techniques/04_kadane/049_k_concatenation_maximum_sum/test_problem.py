from solution import k_concatenation_max_sum


def test_k_concatenation_max_sum_positive_total():
    assert k_concatenation_max_sum([1, 2], 3) == 9


def test_k_concatenation_max_sum_non_positive_total():
    assert k_concatenation_max_sum([1, -2, 1], 5) == 2


def test_k_concatenation_max_sum_all_negative():
    assert k_concatenation_max_sum([-1, -2], 7) == 0


def test_k_concatenation_max_sum_single_copy():
    assert k_concatenation_max_sum([3, -10, 3], 1) == 3


def test_large_many_copies_needs_the_modulo():
    arr = [10_000, -1] * 5_000
    k = 100_000
    assert k_concatenation_max_sum(arr, k) == (49_995_000 * k + 1) % (10**9 + 7)


SPEED = {"expected": "O(n)", "growth": 1, "max_n": 10_000}


def speed_case(n: int):
    arr = [(i * 7919) % 20_001 - 10_000 for i in range(n)]
    return lambda: k_concatenation_max_sum(arr, n)
