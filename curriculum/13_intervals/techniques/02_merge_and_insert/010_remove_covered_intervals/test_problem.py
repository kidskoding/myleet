from solution import remove_covered_intervals


def test_remove_covered_intervals_normal():
    assert remove_covered_intervals([[1, 4], [3, 6], [2, 8]]) == 2


def test_remove_covered_intervals_nested():
    assert remove_covered_intervals([[1, 4], [2, 3]]) == 1


def test_remove_covered_intervals_same_start():
    assert remove_covered_intervals([[1, 2], [1, 4], [3, 4]]) == 1


def test_large_half_covered():
    kept = 15_000
    length = 50_000
    pairs = []
    for i in range(kept):
        pairs.append([2 * i, 2 * i + length])
        pairs.append([2 * i + 1, 2 * i + length - 1])
    intervals = [pairs[(j * 7_919) % len(pairs)] for j in range(len(pairs))]
    assert remove_covered_intervals(intervals) == kept
