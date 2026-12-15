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
    n = 100_000
    spanner = StockSpanner()
    spans = [spanner.next(price) for price in range(1, n + 1)]
    assert spans == list(range(1, n + 1))
