from solution import arrange_coins


def test_arrange_coins_partial_last_row():
    assert arrange_coins(5) == 2


def test_arrange_coins_normal():
    assert arrange_coins(8) == 3


def test_arrange_coins_single():
    assert arrange_coins(1) == 1


def test_arrange_coins_exact_staircase():
    assert arrange_coins(6) == 3


def test_large_many_big_inputs():
    rows = [65_534 - q % 2_000 for q in range(5_000)]
    coins = [r * (r + 1) // 2 + (q * 7) % (r + 1) for q, r in enumerate(rows)]
    assert [arrange_coins(n) for n in coins] == rows
