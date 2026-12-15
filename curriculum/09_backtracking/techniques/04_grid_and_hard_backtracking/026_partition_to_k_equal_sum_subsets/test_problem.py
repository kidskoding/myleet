from solution import can_partition_k_subsets


def test_can_partition_k_subsets_possible():
    assert can_partition_k_subsets([4, 3, 2, 3, 5, 2, 1], 4) is True


def test_can_partition_k_subsets_impossible():
    assert can_partition_k_subsets([1, 2, 3, 4], 3) is False


def test_large_eight_buckets_cannot_be_filled():
    # Target 9: the four 5s each need 4, 3 + 1 or 2 + 2 beside them, and only three such pairs exist.
    assert can_partition_k_subsets([1, 4, 7, 3, 3, 3, 5, 5, 5, 9, 9, 6, 5, 3, 2, 2], 8) is False
    # Target 13: the 12 needs a 1 beside it, and there is none.
    assert can_partition_k_subsets([2, 6, 6, 7, 11, 7, 5, 2, 4, 12, 8, 9, 6, 7, 7, 5], 8) is False
