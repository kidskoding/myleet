from solution import coin_change


def test_coin_change_normal():
    assert coin_change([1, 2, 5], 11) == 3


def test_coin_change_impossible():
    assert coin_change([2], 3) == -1


def test_coin_change_zero_amount():
    assert coin_change([1], 0) == 0


def test_coin_change_empty_coins():
    assert coin_change([], 7) == -1


def test_coin_change_greedy_fails():
    assert coin_change([1, 3, 4], 6) == 2


def test_large_coins_that_do_not_divide_evenly():
    assert coin_change([186, 419, 83, 408], 6249) == 20
