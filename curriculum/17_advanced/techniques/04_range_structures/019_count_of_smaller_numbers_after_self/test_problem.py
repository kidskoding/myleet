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
    half = 20_000
    nums = list(range(half, 0, -1)) + list(range(1, half + 1))
    expected = [2 * (value - 1) for value in range(half, 0, -1)] + [0] * half
    assert count_smaller(nums) == expected
