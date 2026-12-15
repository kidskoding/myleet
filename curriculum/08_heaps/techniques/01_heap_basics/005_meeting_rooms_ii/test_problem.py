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
    n = 60_000
    width = 40_000
    intervals = [[i, i + width] for i in range(n - 1, -1, -1)]
    assert meeting_rooms_ii(intervals) == width


def test_meeting_rooms_ii_back_to_back_reuses_room():
    assert meeting_rooms_ii([[5, 10], [1, 5], [10, 15]]) == 1
