from solution import RandomizedSet


def test_randomized_set_insert_and_remove():
    randomized_set = RandomizedSet()
    assert randomized_set.insert(1) is True
    assert randomized_set.insert(1) is False
    assert randomized_set.remove(1) is True
    assert randomized_set.remove(1) is False


def test_randomized_set_get_random_returns_inserted_value():
    randomized_set = RandomizedSet()
    randomized_set.insert(42)
    assert randomized_set.get_random() == 42


def test_randomized_set_remove_missing_value():
    randomized_set = RandomizedSet()
    assert randomized_set.remove(99) is False


def test_randomized_set_get_random_reaches_every_value():
    randomized_set = RandomizedSet()
    for value in (3, 7, 11):
        randomized_set.insert(value)
    randomized_set.remove(7)
    randomized_set.insert(5)

    picks = {randomized_set.get_random() for _ in range(300)}
    assert picks == {3, 5, 11}


def test_large_inserts_then_removes():
    n = 80_000
    randomized_set = RandomizedSet()
    assert all(randomized_set.insert(value) for value in range(n))
    assert all(randomized_set.remove(value) for value in range(n - 2, -1, -2))
    assert randomized_set.insert(n - 2) is True
    assert randomized_set.insert(n - 1) is False


def test_large_many_random_picks():
    n = 40_000
    randomized_set = RandomizedSet()
    for value in range(n):
        randomized_set.insert(value)
    randomized_set.remove(0)
    picks = [randomized_set.get_random() for _ in range(3 * n // 2)]
    assert all(0 < pick < n for pick in picks)
    assert len(set(picks)) > n // 4
