from solution import trap


def test_trap_normal_case():
    assert trap([0, 1, 0, 2, 1, 0, 1, 3, 2, 1, 2, 1]) == 6


def test_trap_empty():
    assert trap([]) == 0


def test_trap_single_bar():
    assert trap([4]) == 0


def test_trap_no_trapped_water():
    assert trap([1, 2, 3, 4]) == 0


def test_large_valley():
    m = 10_000
    for scale in (1, 4, 10):
        height = [scale * h for h in range(m, 0, -1)] + [scale * h for h in range(1, m + 1)]
        assert trap(height) == scale * m * (m - 1)
