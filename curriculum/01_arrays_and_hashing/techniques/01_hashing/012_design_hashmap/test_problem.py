from solution import MyHashMap


def test_my_hash_map_put_and_get():
    hash_map = MyHashMap()
    hash_map.put(1, 1)
    hash_map.put(2, 2)

    assert hash_map.get(1) == 1
    assert hash_map.get(3) == -1


def test_my_hash_map_overwrites_existing_key():
    hash_map = MyHashMap()
    hash_map.put(2, 2)
    hash_map.put(2, 1)

    assert hash_map.get(2) == 1


def test_my_hash_map_remove():
    hash_map = MyHashMap()
    hash_map.put(2, 1)
    hash_map.remove(2)

    assert hash_map.get(2) == -1


def test_my_hash_map_remove_missing_key_is_a_no_op():
    hash_map = MyHashMap()
    hash_map.remove(5)
    hash_map.put(1, 1)
    hash_map.remove(2)

    assert hash_map.get(1) == 1
    assert hash_map.get(5) == -1


def test_my_hash_map_boundary_keys_and_zero_value():
    hash_map = MyHashMap()
    hash_map.put(0, 7)
    hash_map.put(10**6, 8)
    hash_map.put(3, 0)

    assert hash_map.get(0) == 7
    assert hash_map.get(10**6) == 8
    assert hash_map.get(3) == 0


def test_my_hash_map_colliding_keys_stay_separate():
    keys = [0, 769, 1000, 1009, 1538, 2000, 2018, 10_007, 20_014]
    hash_map = MyHashMap()
    for key in keys:
        hash_map.put(key, key + 1)
    hash_map.remove(1000)
    hash_map.put(769, 5)

    expected = {key: key + 1 for key in keys} | {769: 5, 1000: -1}
    assert [hash_map.get(key) for key in keys] == [expected[key] for key in keys]


SPEED = {"expected": "O(1) per call", "growth": 1, "max_n": 10_000}


def speed_case(n: int):
    keys = [i * 7_919 % 1_000_001 for i in range(n // 2)]

    def run():
        hash_map = MyHashMap()
        for i, key in enumerate(keys):
            hash_map.put(key, i)
        for key in keys[::2]:
            hash_map.get(key + 1)
        for key in keys[1::2]:
            hash_map.remove(key)

    return run
