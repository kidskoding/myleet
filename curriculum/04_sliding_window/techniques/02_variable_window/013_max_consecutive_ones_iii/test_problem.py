from solution import longest_ones


def test_longest_ones_single_element():
    assert longest_ones([1], 0) == 1


def test_longest_ones_normal():
    assert longest_ones([1, 1, 1, 0, 0, 0, 1, 1, 1, 1, 0], 2) == 6


def test_longest_ones_no_flips_allowed():
    assert longest_ones([1, 0, 1, 1, 0], 0) == 2


def test_longest_ones_all_ones():
    assert longest_ones([1, 1, 1], 2) == 3


def test_longest_ones_all_zeros_no_flips():
    assert longest_ones([0, 0, 0], 0) == 0


def test_large_alternating_bits():
    assert longest_ones([1, 0] * 50_000, 25_000) == 50_001
