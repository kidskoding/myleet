from solution import MyCalendarTwo


def test_my_calendar_two_allows_double_book():
    calendar = MyCalendarTwo()
    assert calendar.book(10, 20) is True
    assert calendar.book(50, 60) is True
    assert calendar.book(10, 40) is True


def test_my_calendar_two_rejects_triple_book():
    calendar = MyCalendarTwo()
    calendar.book(10, 20)
    calendar.book(50, 60)
    calendar.book(10, 40)
    assert calendar.book(5, 15) is False
    assert calendar.book(5, 10) is True


def test_large_wide_bookings():
    calendar = MyCalendarTwo()
    width = 10**6
    for _ in range(2):
        for i in range(200):
            assert calendar.book(i * width, (i + 1) * width) is True
    for i in range(200):
        assert calendar.book(i * width + width // 2, i * width + width // 2 + 1) is False
    assert calendar.book(200 * width, 10**9) is True
    assert calendar.book(0, 10**9) is False
