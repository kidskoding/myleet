from solution import delete_and_earn


def test_delete_and_earn_small():
    assert delete_and_earn([3, 4, 2]) == 6


def test_delete_and_earn_with_repeats():
    assert delete_and_earn([2, 2, 3, 3, 3, 4]) == 9


def test_delete_and_earn_single():
    assert delete_and_earn([5]) == 5


def test_large_every_value_repeated():
    nums = [v for v in range(1, 401) for _ in range(50)]
    assert delete_and_earn(nums) == 50 * sum(range(2, 401, 2))
