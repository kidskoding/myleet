from solution import get_maximum_xor


def test_get_maximum_xor_example_one():
    assert get_maximum_xor([0, 1, 1, 3], 2) == [0, 3, 2, 3]


def test_get_maximum_xor_example_two():
    assert get_maximum_xor([2, 3, 4, 7], 3) == [5, 2, 6, 5]


def test_get_maximum_xor_example_three():
    assert get_maximum_xor([0, 1, 2, 2, 5, 7], 3) == [4, 3, 6, 4, 6, 7]


def test_get_maximum_xor_single():
    assert get_maximum_xor([0], 1) == [1]


def test_large_consecutive_values():
    def xor_up_to(x: int) -> int:
        return [x, 1, x + 1, 0][x % 4]

    n, bits = 100_000, 17
    mask = (1 << bits) - 1
    expected = [mask ^ xor_up_to(n - 1 - i) for i in range(n)]
    assert get_maximum_xor(list(range(n)), bits) == expected
