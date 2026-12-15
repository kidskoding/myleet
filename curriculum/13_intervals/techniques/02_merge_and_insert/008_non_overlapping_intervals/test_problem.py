from solution import erase_overlap_intervals


def test_erase_overlap_intervals_empty():
    assert erase_overlap_intervals([]) == 0


def test_erase_overlap_intervals_no_overlap():
    assert erase_overlap_intervals([[1, 2], [2, 3], [3, 4]]) == 0


def test_erase_overlap_intervals_normal():
    assert erase_overlap_intervals([[1, 2], [2, 3], [3, 4], [1, 3]]) == 1


def test_erase_overlap_intervals_all_identical():
    assert erase_overlap_intervals([[1, 2], [1, 2], [1, 2]]) == 2


def test_large_units_beat_long_overlaps():
    starts = range(-50_000, 49_997, 2)
    intervals = []
    for s in starts:
        intervals.append([s, s + 3])
        intervals.append([s, s + 1])
    assert erase_overlap_intervals(intervals) == len(starts)
