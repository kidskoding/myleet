from solution import can_attend_meetings


def test_can_attend_meetings_empty():
    assert can_attend_meetings([]) is True


def test_can_attend_meetings_no_overlap():
    assert can_attend_meetings([[0, 30], [35, 40]]) is True


def test_can_attend_meetings_true():
    assert can_attend_meetings([[7, 10], [2, 4]]) is True


def test_can_attend_meetings_false():
    assert can_attend_meetings([[0, 30], [5, 10], [15, 20]]) is False


def test_can_attend_meetings_touching_meetings():
    assert can_attend_meetings([[10, 15], [5, 10], [15, 20]]) is True


def test_large_back_to_back_day():
    n = 10_000
    for stride in (7_919, 7_907, 7_901, 7_883):
        intervals = [[20 * i, 20 * i + 20] for i in ((j * stride) % n for j in range(n))]
        assert can_attend_meetings(intervals) is True
