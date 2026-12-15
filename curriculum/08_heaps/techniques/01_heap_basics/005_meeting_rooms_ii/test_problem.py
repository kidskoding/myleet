from solution import meeting_rooms_ii


def test_meeting_rooms_ii_normal():
    assert meeting_rooms_ii([[0, 30], [5, 10], [15, 20]]) == 2


def test_meeting_rooms_ii_no_overlap():
    assert meeting_rooms_ii([[7, 10], [2, 4]]) == 1


def test_meeting_rooms_ii_empty():
    assert meeting_rooms_ii([]) == 0


def test_meeting_rooms_ii_single():
    assert meeting_rooms_ii([[1, 5]]) == 1


def test_large_many_long_overlapping_meetings():
    for n, width in ((10_000, 10_000), (10_000, 8_000), (9_999, 9_000), (10_000, 9_500), (9_998, 9_998)):
        intervals = [[i, i + width] for i in range(n - 1, -1, -1)]
        assert meeting_rooms_ii(intervals) == min(n, width)


def test_meeting_rooms_ii_back_to_back_reuses_room():
    assert meeting_rooms_ii([[5, 10], [1, 5], [10, 15]]) == 1
