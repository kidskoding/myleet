from solution import longest_mountain


def test_longest_mountain_normal():
    assert longest_mountain([2, 1, 4, 7, 3, 2, 5]) == 5


def test_longest_mountain_flat():
    assert longest_mountain([2, 2, 2]) == 0


def test_longest_mountain_minimum():
    assert longest_mountain([0, 1, 0]) == 3


def test_longest_mountain_only_climbs():
    assert longest_mountain([1, 2, 3, 4, 5]) == 0


def test_large_five_tall_mountains():
    arr: list[int] = []
    for peak in (9_000, 10_000, 9_500, 9_999, 8_000):
        arr += list(range(peak)) + list(range(peak, -1, -1))
    assert longest_mountain(arr) == 2 * 10_000 + 1
