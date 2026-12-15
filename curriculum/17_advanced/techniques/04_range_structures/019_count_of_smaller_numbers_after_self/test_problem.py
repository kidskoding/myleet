from solution import count_smaller


def test_count_smaller_normal():
    assert count_smaller([5, 2, 6, 1]) == [2, 1, 1, 0]


def test_count_smaller_sorted_ascending():
    assert count_smaller([1, 2, 3]) == [0, 0, 0]


def test_count_smaller_empty():
    assert count_smaller([]) == []


def test_count_smaller_duplicates_and_negatives():
    assert count_smaller([-1, -1, 2, -3, 2]) == [1, 1, 1, 0, 0]


def test_large_descending_then_ascending():
    low, high = -9_999, 10_000
    nums = list(range(high, low - 1, -1)) + list(range(low, high + 1))
    expected = [2 * (value - low) for value in range(high, low - 1, -1)] + [0] * (high - low + 1)
    assert count_smaller(nums) == expected
