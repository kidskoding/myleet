from solution import LFUCache


def test_lfu_cache_evicts_least_frequent():
    cache = LFUCache(2)
    cache.put(1, 1)
    cache.put(2, 2)

    assert cache.get(1) == 1
    cache.put(3, 3)
    assert cache.get(2) == -1
    assert cache.get(3) == 3
    cache.put(4, 4)
    assert cache.get(1) == -1
    assert cache.get(3) == 3
    assert cache.get(4) == 4


def test_lfu_cache_zero_capacity():
    cache = LFUCache(0)
    cache.put(1, 1)

    assert cache.get(1) == -1


def test_lfu_cache_update_existing_key():
    cache = LFUCache(2)
    cache.put(1, 1)
    cache.put(1, 5)

    assert cache.get(1) == 5


def test_lfu_cache_tie_breaks_by_least_recent():
    cache = LFUCache(2)
    cache.put(1, 1)
    cache.put(2, 2)
    cache.put(3, 3)

    assert cache.get(1) == -1
    assert cache.get(2) == 2
    assert cache.get(3) == 3


def test_large_churn_on_a_full_cache():
    capacity = 10_000
    cache = LFUCache(capacity)
    for key in range(capacity):
        cache.put(key, key)
    for key in range(capacity):
        assert cache.get(key) == key
    for key in range(capacity, capacity + 20_000):
        cache.put(key, key)
        assert cache.get(key - 1) == (-1 if key > capacity else key - 1)
    last = capacity + 20_000 - 1
    assert cache.get(last) == last
    assert cache.get(0) == -1
    assert cache.get(1) == 1
