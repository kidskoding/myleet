from solution import ProductOfNumbers


def test_product_of_numbers_example():
    p = ProductOfNumbers()
    for num in [3, 0, 2, 5, 4]:
        p.add(num)
    assert p.get_product(2) == 20
    assert p.get_product(3) == 40
    assert p.get_product(4) == 0
    p.add(8)
    assert p.get_product(2) == 32


def test_product_of_numbers_single():
    p = ProductOfNumbers()
    p.add(7)
    assert p.get_product(1) == 7


def test_product_of_numbers_whole_stream():
    p = ProductOfNumbers()
    for num in [2, 3, 4]:
        p.add(num)
    assert p.get_product(3) == 24


def test_product_of_numbers_zero_is_last():
    p = ProductOfNumbers()
    for num in [5, 6, 0]:
        p.add(num)
    assert p.get_product(1) == 0
    assert p.get_product(3) == 0


def test_product_of_numbers_multiple_zeros():
    p = ProductOfNumbers()
    for num in [0, 4, 0, 2, 3]:
        p.add(num)
    assert p.get_product(2) == 6
    assert p.get_product(3) == 0
    assert p.get_product(5) == 0


def test_product_of_numbers_ones():
    p = ProductOfNumbers()
    for num in [1, 1, 1, 9]:
        p.add(num)
    assert p.get_product(4) == 9


def test_large_long_windows():
    n = 20_000
    for z in (1_000, 1_500, 1_900):
        p = ProductOfNumbers()
        for i in range(n):
            p.add(0 if i == z else 2 if i % 2_000 == 1_999 else 1)
        got = []
        expected = []
        for j in range(n):
            if j % 10 == 0:
                k = n - z + j % z
                expected.append(0)
            else:
                k = n - z - 1 - j % 2_000
                expected.append(2 ** (n // 2_000 - (n - k) // 2_000))
            got.append(p.get_product(k))
        assert got == expected
