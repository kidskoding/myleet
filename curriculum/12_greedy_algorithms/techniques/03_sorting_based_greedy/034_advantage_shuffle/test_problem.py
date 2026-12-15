import random

from solution import advantage_count


def wins(result: list[int], nums1: list[int], nums2: list[int]) -> int:
    assert sorted(result) == sorted(nums1)
    return sum(a > b for a, b in zip(result, nums2))


def test_advantage_count_normal():
    nums1, nums2 = [2, 7, 11, 15], [1, 10, 4, 11]
    assert wins(advantage_count(list(nums1), nums2), nums1, nums2) == 4


def test_advantage_count_partial():
    nums1, nums2 = [12, 24, 8, 32], [13, 25, 32, 11]
    assert wins(advantage_count(list(nums1), nums2), nums1, nums2) == 3


def test_large_every_card_can_win():
    n = 100_000
    nums1 = list(range(1, n + 1))
    nums2 = list(range(n))
    rng = random.Random(17)
    rng.shuffle(nums1)
    rng.shuffle(nums2)
    result = advantage_count(nums1, nums2)
    assert sorted(result) == list(range(1, n + 1))
    assert sum(a > b for a, b in zip(result, nums2)) == n
