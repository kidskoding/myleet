from solution import my_sqrt


def test_my_sqrt_perfect_square():
    assert my_sqrt(4) == 2


def test_my_sqrt_rounds_down():
    assert my_sqrt(8) == 2


def test_my_sqrt_zero():
    assert my_sqrt(0) == 0


def test_my_sqrt_one():
    assert my_sqrt(1) == 1


def test_my_sqrt_largest_input():
    assert my_sqrt(2**31 - 1) == 46340


def test_large_many_big_inputs():
    roots = [46_339 - q % 2_000 for q in range(8_000)]
    xs = [r * r + (q * 7) % (2 * r + 1) for q, r in enumerate(roots)]
    assert [my_sqrt(x) for x in xs] == roots
