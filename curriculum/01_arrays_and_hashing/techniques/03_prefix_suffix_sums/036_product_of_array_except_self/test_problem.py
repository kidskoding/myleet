from solution import product_except_self


def test_product_except_self_normal():
    assert product_except_self([1, 2, 3, 4]) == [24, 12, 8, 6]


def test_product_except_self_with_zero():
    assert product_except_self([1, 0, 3]) == [0, 3, 0]


def test_product_except_self_two_elements():
    assert product_except_self([3, 5]) == [5, 3]


def test_product_except_self_two_zeros():
    assert product_except_self([0, 4, 0]) == [0, 0, 0]


def test_large_mostly_ones():
    n = 100_000
    nums = [1] * n
    nums[7] = -1
    nums[n // 2] = 2
    nums[n - 3] = -1
    assert product_except_self(nums) == [2 // x for x in nums]


SPEED = {"expected": "O(n)", "growth": 1, "max_n": 100_000}


def speed_case(n: int):
    nums = [1] * n
    nums[7] = -1
    nums[n // 2] = 2
    nums[n - 3] = -1
    return lambda: product_except_self(nums)
