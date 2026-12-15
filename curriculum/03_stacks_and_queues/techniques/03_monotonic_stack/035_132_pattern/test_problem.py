from solution import find132pattern


def test_find132pattern_increasing_has_none():
    assert find132pattern([1, 2, 3, 4]) is False


def test_find132pattern_present():
    assert find132pattern([3, 1, 4, 2]) is True


def test_find132pattern_with_negatives():
    assert find132pattern([-1, 3, 2, 0]) is True


def test_find132pattern_needs_strict_inequalities():
    assert find132pattern([1, 0, 1, -4, -3]) is False


def test_large_pattern_only_at_the_end():
    n = 100_000
    nums = list(range(n)) + [n - 2]
    assert find132pattern(nums) is True
