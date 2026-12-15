from solution import partition_disjoint


def test_partition_disjoint_normal():
    assert partition_disjoint([5, 0, 3, 8, 6]) == 3


def test_partition_disjoint_longer():
    assert partition_disjoint([1, 1, 1, 0, 6, 12]) == 4


def test_large_split_before_the_last_element():
    n = 100_000
    nums = list(range(n - 1, 0, -1)) + [n - 1]
    assert partition_disjoint(nums) == n - 1
