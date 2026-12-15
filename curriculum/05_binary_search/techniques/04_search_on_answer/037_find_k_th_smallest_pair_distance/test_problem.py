from solution import smallest_distance_pair


def test_smallest_distance_pair_zero_distance():
    assert smallest_distance_pair([1, 3, 1], 1) == 0


def test_smallest_distance_pair_all_equal():
    assert smallest_distance_pair([1, 1, 1], 2) == 0


def test_smallest_distance_pair_largest_gap():
    assert smallest_distance_pair([1, 6, 1], 3) == 5


def test_large_many_pairs():
    for n, d in ((10_000, 1_234), (9_000, 4_321)):
        nums = [3 * ((i * 7_919) % n) for i in range(n)]
        # Distance 3 * j occurs n - j times, so this k is the first pair at distance 3 * d.
        k = (d - 1) * n - (d - 1) * d // 2 + 1
        assert smallest_distance_pair(nums, k) == 3 * d
