from solution import longest_mountain


def test_longest_mountain_normal():
    assert longest_mountain([2, 1, 4, 7, 3, 2, 5]) == 5


def test_longest_mountain_flat():
    assert longest_mountain([2, 2, 2]) == 0


def test_longest_mountain_minimum():
    assert longest_mountain([0, 1, 0]) == 3


def test_longest_mountain_only_climbs():
    assert longest_mountain([1, 2, 3, 4, 5]) == 0


def test_large_tall_mountains():
    for t in range(14):
        peaks = (4_999 - 150 * t, 150 * t) if t % 2 else (150 * t, 4_999 - 150 * t)
        arr: list[int] = []
        for peak in peaks:
            arr += list(range(peak)) + list(range(peak, -1, -1))
        assert longest_mountain(arr) == 2 * max(peaks) + 1


SPEED = {"expected": "O(n)", "growth": 1, "max_n": 10_000}


def speed_case(n: int):
    peak = n // 2
    arr = list(range(peak)) + list(range(peak, 2 * peak - n, -1))
    return lambda: longest_mountain(arr)
