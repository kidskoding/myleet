from solution import can_partition_k_subsets


def test_can_partition_k_subsets_possible():
    assert can_partition_k_subsets([4, 3, 2, 3, 5, 2, 1], 4) is True


def test_can_partition_k_subsets_impossible():
    assert can_partition_k_subsets([1, 2, 3, 4], 3) is False


def test_large_eight_buckets_cannot_be_filled():
    assert can_partition_k_subsets([4, 4, 7, 3, 3, 3, 5, 5, 5, 9, 9, 3, 5, 3, 2, 2], 8) is False
