from solution import MyCalendar


def test_my_calendar_accepts_non_overlapping():
    calendar = MyCalendar()
    assert calendar.book(10, 20) is True
    assert calendar.book(20, 30) is True


def test_my_calendar_rejects_overlap():
    calendar = MyCalendar()
    assert calendar.book(10, 20) is True
    assert calendar.book(15, 25) is False


def test_my_calendar_rejects_booking_that_covers_another():
    calendar = MyCalendar()
    assert calendar.book(10, 20) is True
    assert calendar.book(5, 25) is False
    assert calendar.book(5, 10) is True


def test_large_wide_bookings():
    calendar = MyCalendar()
    width = 10**6
    for i in range(0, 600, 2):
        assert calendar.book(i * width, (i + 1) * width) is True
    for i in range(1, 600, 2):
        assert calendar.book(i * width, (i + 1) * width) is True
    assert calendar.book(5 * width - 1, 5 * width + 1) is False
    assert calendar.book(0, 10**9) is False
    assert calendar.book(600 * width, 10**9) is True
