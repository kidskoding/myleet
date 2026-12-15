from solution import corp_flight_bookings


def test_corp_flight_bookings_normal():
    bookings = [[1, 2, 10], [2, 3, 20], [2, 5, 25]]
    assert corp_flight_bookings(bookings, 5) == [10, 55, 45, 25, 25]


def test_corp_flight_bookings_single_flight():
    assert corp_flight_bookings([[1, 2, 10], [2, 2, 15]], 2) == [10, 25]


def test_large_wide_bookings():
    n = 30_000
    bookings = [[1 + k % 10, n - k % 10, 1] for k in range(n)]
    per_offset = n // 10
    expected = [per_offset * min(10, f, n - f + 1) for f in range(1, n + 1)]
    assert corp_flight_bookings(bookings, n) == expected
