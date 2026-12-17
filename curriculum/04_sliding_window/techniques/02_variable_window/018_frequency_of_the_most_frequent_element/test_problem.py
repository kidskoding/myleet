from solution import max_frequency


def test_max_frequency_all_equal():
    assert max_frequency([1, 2, 4], 5) == 3


def test_max_frequency_limited():
    assert max_frequency([1, 4, 8, 13], 5) == 2


def test_max_frequency_no_moves_help():
    assert max_frequency([3, 9, 6], 2) == 1


def test_large_many_copies_of_each_value():
    nums = [v for _ in range(1_000) for v in range(100, 0, -1)]
    # Raising the 13 values just under the top by 1..13 costs 1000 * (1 + ... + 13) = 91_000.
    assert max_frequency(nums, 91_000) == 14_000


SPEED = {"expected": "O(n log n)", "growth": 1, "max_n": 100_000}


def speed_case(n: int):
    nums = [(i * 7) % 10 + 1 for i in range(n)]
    return lambda: max_frequency(nums, n)
