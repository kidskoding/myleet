from solution import StockSpanner


def test_stock_spanner_increasing_prices():
    spanner = StockSpanner()
    assert spanner.next(100) == 1
    assert spanner.next(80) == 1
    assert spanner.next(60) == 1
    assert spanner.next(70) == 2
    assert spanner.next(60) == 1
    assert spanner.next(75) == 4
    assert spanner.next(85) == 6


def test_stock_spanner_single_call():
    spanner = StockSpanner()
    assert spanner.next(50) == 1


def test_large_rising_prices():
    n = 10_000
    for start, step in ((1, 1), (5, 9), (100_000 - n + 1, 1), (7, 3), (2, 10), (50_000, 5), (11, 4)):
        spanner = StockSpanner()
        spans = [spanner.next(start + step * i) for i in range(n)]
        assert spans == list(range(1, n + 1))
