from solution import LRUCache


def test_lru_cache_eviction_sequence():
    cache = LRUCache(2)
    cache.put(1, 1)
    cache.put(2, 2)
    assert cache.get(1) == 1
    cache.put(3, 3)  # evicts key 2
    assert cache.get(2) == -1
    cache.put(4, 4)  # evicts key 1
    assert cache.get(1) == -1
    assert cache.get(3) == 3
    assert cache.get(4) == 4


def test_lru_cache_update_existing():
    cache = LRUCache(2)
    cache.put(1, 1)
    cache.put(1, 10)
    assert cache.get(1) == 10


def test_lru_cache_get_refreshes_recency():
    cache = LRUCache(2)
    cache.put(1, 1)
    cache.put(2, 2)
    assert cache.get(1) == 1
    cache.put(3, 3)
    assert cache.get(1) == 1
    assert cache.get(2) == -1


def test_lru_cache_capacity_one():
    cache = LRUCache(1)
    cache.put(1, 1)
    cache.put(2, 2)
    assert cache.get(1) == -1
    assert cache.get(2) == 2


def test_large_many_hits_on_a_full_cache():
    capacity = 30_000
    cache = LRUCache(capacity)
    for key in range(capacity):
        cache.put(key, key + 1)
    for step in range(200_000):
        key = step % capacity
        assert cache.get(key) == key + 1
        assert cache.get(key) == key + 1
    oldest = 200_000 % capacity
    cache.put(capacity, 0)
    assert cache.get(oldest) == -1
    assert cache.get(oldest + 1) == oldest + 2
