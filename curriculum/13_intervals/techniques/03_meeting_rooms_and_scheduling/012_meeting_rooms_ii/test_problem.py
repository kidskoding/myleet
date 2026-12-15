from solution import min_meeting_rooms


def test_min_meeting_rooms_empty():
    assert min_meeting_rooms([]) == 0


def test_min_meeting_rooms_single_meeting():
    assert min_meeting_rooms([[1, 5]]) == 1


def test_min_meeting_rooms_normal():
    assert min_meeting_rooms([[0, 30], [5, 10], [15, 20]]) == 2


def test_min_meeting_rooms_back_to_back():
    assert min_meeting_rooms([[7, 10], [2, 4]]) == 1


def test_large_long_overlapping_meetings():
    n = 10_000
    length = 50_000
    for stride in (7_919, 7_907, 7_901, 7_883):
        intervals = [[10 * i, 10 * i + length] for i in ((j * stride) % n for j in range(n))]
        assert min_meeting_rooms(intervals) == length // 10
