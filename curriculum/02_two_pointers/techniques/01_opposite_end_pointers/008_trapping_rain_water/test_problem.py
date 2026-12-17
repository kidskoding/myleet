from solution import trap


def test_trap_empty():
    assert trap([]) == 0


def test_trap_no_water():
    assert trap([1, 2, 3, 4]) == 0


def test_trap_normal():
    assert trap([0, 1, 0, 2, 1, 0, 1, 3, 2, 1, 2, 1]) == 6


def test_large_v_shaped_valley():
    c = 9_999
    for scale in (1, 4, 10):
        height = [scale * abs(i - c) for i in range(2 * c + 1)]
        assert trap(height) == scale * c * c


SPEED = {"expected": "O(n)", "growth": 1, "max_n": 19_999}


def speed_case(n: int):
    height = [(i * 7_919) % 100_001 for i in range(n)]
    return lambda: trap(height)
