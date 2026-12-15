import random

from solution import sort_array


def test_sort_array_normal():
    assert sort_array([5, 2, 3, 1]) == [1, 2, 3, 5]


def test_sort_array_duplicates():
    assert sort_array([5, 1, 1, 2, 0, 0]) == [0, 0, 1, 1, 2, 5]


def test_sort_array_single():
    assert sort_array([1]) == [1]


def test_sort_array_empty():
    assert sort_array([]) == []


def test_sort_array_already_sorted():
    assert sort_array([1, 2, 3]) == [1, 2, 3]


def test_sort_array_negatives():
    assert sort_array([3, -1, 0, -5, 3]) == [-5, -1, 0, 3, 3]


def test_large_reverse_sorted_random_values():
    rng = random.Random(52)
    expected = sorted(rng.randint(-50_000, 50_000) for _ in range(40_000))
    assert sort_array(expected[::-1]) == expected
