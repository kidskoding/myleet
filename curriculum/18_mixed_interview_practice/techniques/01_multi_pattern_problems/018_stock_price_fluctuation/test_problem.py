from solution import StockPrice


def test_stock_price_tracks_current_and_extremes():
    stock = StockPrice()
    stock.update(1, 10)
    stock.update(2, 5)

    assert stock.current() == 5
    assert stock.maximum() == 10


def test_stock_price_corrects_a_record():
    stock = StockPrice()
    stock.update(1, 10)
    stock.update(2, 5)
    stock.update(1, 3)

    assert stock.maximum() == 5
    assert stock.minimum() == 3


def test_stock_price_out_of_order_timestamps():
    stock = StockPrice()
    stock.update(5, 7)
    stock.update(2, 9)

    assert stock.current() == 7
    assert stock.maximum() == 9
    assert stock.minimum() == 7


def test_large_corrections_after_a_long_history():
    n, corrections = 50_000, 25_000
    stock = StockPrice()
    for t in range(1, n + 1):
        stock.update(t, t)
    for t in range(1, corrections + 1):
        stock.update(t, n + t)
        assert stock.maximum() == n + t
        assert stock.minimum() == t + 1
    assert stock.current() == n
