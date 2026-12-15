from solution import max_product


def test_max_product_normal():
    assert max_product([2, 3, -2, 4]) == 6


def test_max_product_with_zero():
    assert max_product([-2, 0, -1]) == 0


def test_max_product_two_negatives():
    assert max_product([-2, 3, -4]) == 24


def test_max_product_single_negative():
    assert max_product([-2]) == -2


def test_large_two_negatives_cancel():
    for n in (20_000, 19_000):
        nums = [1] * n
        nums[5] = 0
        nums[100] = -1
        nums[n - 100] = -1
        nums[n // 2] = 2
        nums[n // 2 + 1] = 3
        assert max_product(nums) == 6
