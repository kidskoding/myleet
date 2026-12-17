from solution import top_k_frequent


def test_top_k_frequent_normal():
    assert set(top_k_frequent([1, 1, 1, 2, 2, 3], 2)) == {1, 2}


def test_top_k_frequent_single_element():
    assert top_k_frequent([1], 1) == [1]


def test_top_k_frequent_k_equals_distinct_count():
    assert sorted(top_k_frequent([1, 2, 3], 3)) == [1, 2, 3]


def test_top_k_frequent_breaks_a_tie():
    assert set(top_k_frequent([1, 1, 2, 2, 3], 2)) == {1, 2}


def test_top_k_frequent_with_negatives():
    assert set(top_k_frequent([-1, -1, -1, -2, -2, 5], 2)) == {-1, -2}


SPEED = {"expected": "O(n log k)", "growth": 1, "max_n": 100_000}


def speed_case(n: int):
    half = n // 4
    nums = list(range(half, n - half)) + list(range(half)) * 2
    return lambda: top_k_frequent(nums, half)
