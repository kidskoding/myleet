from itertools import combinations

from solution import permute_unique


def to_sorted_lists(result: list[list]) -> list[tuple]:
    return sorted(tuple(group) for group in result)


def test_permute_unique_all_same():
    assert permute_unique([1, 1]) == [[1, 1]]


def test_permute_unique_normal():
    assert to_sorted_lists(permute_unique([1, 1, 2])) == to_sorted_lists([[1, 1, 2], [1, 2, 1], [2, 1, 1]])


def test_large_eight_values_with_two_kinds():
    for low in range(-10, 10, 2):
        for high in range(low + 1, 11, 2):
            for count in range(1, 8):
                result = permute_unique([low] * count + [high] * (8 - count))
                expected = sorted(tuple(low if i in lows else high for i in range(8)) for lows in combinations(range(8), count))
                assert to_sorted_lists(result) == expected
