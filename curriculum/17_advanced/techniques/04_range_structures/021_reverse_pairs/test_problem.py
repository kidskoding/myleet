from solution import reverse_pairs


def test_reverse_pairs_normal():
    assert reverse_pairs([1, 3, 2, 3, 1]) == 2


def test_reverse_pairs_more():
    assert reverse_pairs([2, 4, 3, 5, 1]) == 3


def test_reverse_pairs_negative_values():
    assert reverse_pairs([-5, -5]) == 1
    assert reverse_pairs([5, -1, -3]) == 3


def test_large_descending():
    n = 40_000
    nums = list(range(n, 0, -1))
    assert reverse_pairs(nums) == sum(n - 2 * small for small in range(1, n // 2 + 1))
