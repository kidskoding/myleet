from solution import RangeModule


def test_range_module_add_and_query():
    module = RangeModule()
    module.add_range(10, 20)
    assert module.query_range(10, 14) is True
    assert module.query_range(13, 21) is False


def test_range_module_remove_range():
    module = RangeModule()
    module.add_range(10, 20)
    module.remove_range(14, 16)
    assert module.query_range(10, 14) is True
    assert module.query_range(13, 17) is False
    assert module.query_range(16, 20) is True


def test_range_module_query_empty():
    module = RangeModule()
    assert module.query_range(1, 5) is False


def test_range_module_add_bridges_ranges():
    module = RangeModule()
    module.add_range(1, 3)
    module.add_range(5, 7)
    module.add_range(3, 5)
    assert module.query_range(1, 7) is True
    module.remove_range(1, 7)
    assert module.query_range(2, 3) is False


def test_large_wide_ranges():
    module = RangeModule()
    width = 10**6
    holes = 200
    module.add_range(1, 10**9)
    for i in range(1, holes + 1):
        module.remove_range(2 * i * width, (2 * i + 1) * width)
    assert module.query_range(1, 10**9) is False
    assert module.query_range(1, 2 * width) is True
    for i in range(1, holes + 1):
        assert module.query_range((2 * i + 1) * width, (2 * i + 2) * width) is True
        assert module.query_range(2 * i * width - 1, 2 * i * width + 1) is False
    for i in range(1, holes + 1):
        module.add_range(2 * i * width, (2 * i + 1) * width)
    assert module.query_range(1, 10**9) is True
