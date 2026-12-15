from solution import max_satisfied


def test_max_satisfied_uses_window():
    customers = [1, 0, 1, 2, 1, 1, 7, 5]
    grumpy = [0, 1, 0, 1, 0, 1, 0, 1]

    assert max_satisfied(customers, grumpy, 3) == 16


def test_max_satisfied_single_minute():
    assert max_satisfied([1], [0], 1) == 1


def test_max_satisfied_always_grumpy_whole_day():
    assert max_satisfied([3, 1, 4], [1, 1, 1], 3) == 8


def test_large_grumpy_block_in_the_middle():
    n, minutes = 100_000, 40_000
    start = 30_000
    customers = [2 if start <= i < start + minutes else 1 for i in range(n)]
    grumpy = [1 if start <= i < start + minutes else i % 2 for i in range(n)]
    assert max_satisfied(customers, grumpy, minutes) == 30_000 + 2 * minutes
