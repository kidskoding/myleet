from solution import trap


def test_trap_empty():
    assert trap([]) == 0


def test_trap_no_water():
    assert trap([1, 2, 3, 4]) == 0


def test_trap_normal():
    assert trap([0, 1, 0, 2, 1, 0, 1, 3, 2, 1, 2, 1]) == 6


def test_large_v_shaped_valley():
    c = 100_000
    height = [abs(i - c) for i in range(2 * c + 1)]
    assert trap(height) == c * c
