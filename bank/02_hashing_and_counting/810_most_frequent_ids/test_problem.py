from solution import most_frequent_ids


def test_most_frequent_ids_removal_changes_leader():
    assert most_frequent_ids([2, 3, 2, 1], [3, 2, -3, 1]) == [3, 3, 2, 2]


def test_most_frequent_ids_empty_collection():
    assert most_frequent_ids([5, 5, 3], [2, -2, 1]) == [2, 0, 1]


def test_most_frequent_ids_single_step():
    assert most_frequent_ids([7], [4]) == [4]


def test_most_frequent_ids_partial_removal():
    assert most_frequent_ids([1, 2, 1, 2], [5, 3, -4, 1]) == [5, 5, 3, 4]


def test_most_frequent_ids_large_counts():
    assert most_frequent_ids([1, 1], [100_000, 100_000]) == [100_000, 200_000]


def test_large_all_distinct_ids():
    n = 100_000
    freq = [i % 1_000 + 1 for i in range(n)]
    assert most_frequent_ids(list(range(1, n + 1)), freq) == [min(i, 999) + 1 for i in range(n)]
