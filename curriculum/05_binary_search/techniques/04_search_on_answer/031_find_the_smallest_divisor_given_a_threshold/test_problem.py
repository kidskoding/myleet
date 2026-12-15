from solution import smallest_divisor


def test_smallest_divisor_normal():
    assert smallest_divisor([1, 2, 5, 9], 6) == 5


def test_smallest_divisor_tight_threshold():
    assert smallest_divisor([44, 22, 33, 11, 1], 5) == 44


def test_smallest_divisor_loose_threshold():
    assert smallest_divisor([1, 2, 5, 9], 1_000_000) == 1


def test_large_divisor_far_from_both_ends():
    divisor = 100_003
    multiples = [(i * 4) % 9 + 1 for i in range(10_000)]
    nums = [divisor * c for c in multiples]
    assert smallest_divisor(nums, sum(multiples)) == divisor
