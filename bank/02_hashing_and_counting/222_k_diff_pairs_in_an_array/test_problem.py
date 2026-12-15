from solution import find_pairs


def test_find_pairs_example():
    assert find_pairs([3, 1, 4, 1, 5], 2) == 2


def test_find_pairs_consecutive():
    assert find_pairs([1, 2, 3, 4, 5], 1) == 4


def test_find_pairs_zero_k():
    assert find_pairs([1, 3, 1, 5, 4], 0) == 1
    assert find_pairs([1, 1, 1, 1], 0) == 1


def test_find_pairs_negatives():
    assert find_pairs([-1, -2, -3], 1) == 2


def test_find_pairs_single():
    assert find_pairs([1], 0) == 0


def test_large_every_value_twice():
    m = 5_000
    for offset in range(4):
        nums = list(range(offset, offset + 2 * m, 2)) * 2
        assert find_pairs(nums, 2) == m - 1
