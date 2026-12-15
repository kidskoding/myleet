from solution import create_sorted_array


def test_create_sorted_array_normal():
    assert create_sorted_array([1, 5, 6, 2]) == 1


def test_create_sorted_array_another():
    assert create_sorted_array([1, 2, 3, 6, 5, 4]) == 3


def test_create_sorted_array_duplicates():
    assert create_sorted_array([1, 3, 3, 3, 2, 4, 2, 1, 2]) == 4


def test_create_sorted_array_single():
    assert create_sorted_array([1]) == 0


def test_large_climb_then_descend():
    half = 20_000
    instructions = list(range(1, half + 1)) + list(range(half, 0, -1))
    expected = sum(min(value - 1, 2 * (half - value)) for value in range(1, half + 1))
    assert create_sorted_array(instructions) == expected % (10**9 + 7)
