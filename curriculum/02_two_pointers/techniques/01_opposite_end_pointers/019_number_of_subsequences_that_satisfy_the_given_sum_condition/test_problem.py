from solution import num_subseq


def test_num_subseq_normal():
    assert num_subseq([3, 5, 6, 7], 9) == 4


def test_num_subseq_with_duplicates():
    assert num_subseq([3, 3, 6, 8], 10) == 6


def test_num_subseq_larger():
    assert num_subseq([2, 3, 3, 4, 6, 7], 12) == 61


def test_large_interleaved_range():
    n = 50_000
    nums = list(range(2, n + 1, 2)) + list(range(1, n + 1, 2))
    expected = sum(pow(2, n + 1 - 2 * i, 10**9 + 7) for i in range(1, n // 2 + 1)) % (10**9 + 7)
    assert num_subseq(nums, n + 1) == expected


SPEED = {"expected": "O(n log n)", "growth": 1, "max_n": 50_000}


def speed_case(n: int):
    nums = list(range(2, n + 1, 2)) + list(range(1, n + 1, 2))
    return lambda: num_subseq(nums, n + 1)
