from solution import min_stone_sum


def test_min_stone_sum_two_operations():
    assert min_stone_sum([5, 4, 9], 2) == 12


def test_min_stone_sum_three_operations():
    assert min_stone_sum([4, 3, 6, 7], 3) == 12


def test_large_many_halvings():
    n = 60_000
    piles = [1_000 if i % 2 else 2_000 for i in range(n)]
    assert min_stone_sum(piles, n) == (n // 2) * 1_000 + (n // 2) * 500
