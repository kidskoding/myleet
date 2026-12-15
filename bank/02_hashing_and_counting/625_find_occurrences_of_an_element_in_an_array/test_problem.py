from solution import occurrences_of_element


def test_occurrences_of_element_example():
    assert occurrences_of_element([1, 3, 1, 7], [1, 3, 2, 4], 1) == [0, -1, 2, -1]


def test_occurrences_of_element_absent():
    assert occurrences_of_element([1, 2, 3], [10], 5) == [-1]


def test_occurrences_of_element_all_match():
    assert occurrences_of_element([5, 5, 5], [1, 2, 3, 4], 5) == [0, 1, 2, -1]


def test_occurrences_of_element_repeated_query():
    assert occurrences_of_element([2, 9, 2], [2, 2, 1], 2) == [2, 2, 0]


def test_large_every_other_element_matches():
    n = 100_000
    nums = [7 if i % 2 == 0 else 8 for i in range(n)]
    queries = list(range(n, 0, -1))
    expected = [2 * (q - 1) if q <= n // 2 else -1 for q in queries]
    assert occurrences_of_element(nums, queries, 7) == expected
