from solution import maximum_product


def test_maximum_product_small():
    assert maximum_product([0, 4], 5) == 20


def test_maximum_product_spreads_increments():
    assert maximum_product([6, 3, 3, 2], 2) == 216


def test_large_many_increments():
    n = 100_000
    nums = [i % 2 for i in range(n)]
    assert maximum_product(nums, n) == pow(2, n // 2, 10**9 + 7)
