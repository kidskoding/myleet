from solution import SummaryRanges


def test_summary_ranges_stream_single_value():
    ranges = SummaryRanges()
    ranges.add_num(1)
    assert ranges.get_intervals() == [[1, 1]]


def test_summary_ranges_stream_merges_consecutive():
    ranges = SummaryRanges()
    for value in (1, 3, 7, 2, 6):
        ranges.add_num(value)
    assert ranges.get_intervals() == [[1, 3], [6, 7]]


def test_summary_ranges_stream_bridges_gap():
    ranges = SummaryRanges()
    for value in (1, 3, 7, 2, 6):
        ranges.add_num(value)
    ranges.add_num(4)
    assert ranges.get_intervals() == [[1, 4], [6, 7]]


def test_summary_ranges_stream_duplicate_inside_interval():
    ranges = SummaryRanges()
    for value in (0, 1, 2, 1, 0, 2):
        ranges.add_num(value)
    assert ranges.get_intervals() == [[0, 2]]


def test_large_long_stream_with_repeats():
    gaps = {2500, 5000, 7500}
    present = [v for v in range(10_000) if v not in gaps]
    values = [present[(j * 7_919) % len(present)] for j in range(len(present))]
    ranges = SummaryRanges()
    for value in values + values[::-1]:
        ranges.add_num(value)
    expected = [[0, 2499], [2501, 4999], [5001, 7499], [7501, 9999]]
    for _ in range(100):
        assert ranges.get_intervals() == expected
