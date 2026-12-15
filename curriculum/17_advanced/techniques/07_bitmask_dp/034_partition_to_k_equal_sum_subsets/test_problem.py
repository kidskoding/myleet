from solution import can_partition_k_subsets


def test_can_partition_k_subsets_empty():
    assert can_partition_k_subsets([], 0) is True


def test_can_partition_k_subsets_single_bucket():
    assert can_partition_k_subsets([1, 2, 3, 4], 1) is True


def test_can_partition_k_subsets_normal():
    assert can_partition_k_subsets([4, 3, 2, 3, 5, 2, 1], 4) is True


def test_can_partition_k_subsets_impossible():
    assert can_partition_k_subsets([1, 2, 3, 4], 3) is False


def test_can_partition_k_subsets_sum_not_divisible():
    assert can_partition_k_subsets([1, 2, 3, 5], 2) is False


def test_can_partition_k_subsets_greedy_trap():
    assert can_partition_k_subsets([2, 2, 2, 2, 3, 4, 5], 4) is False
    assert can_partition_k_subsets([1, 1, 1, 1, 2, 2, 2, 2], 4) is True
