from itertools import combinations

from solution import permute_unique


def to_sorted_lists(result: list[list]) -> list[tuple]:
    return sorted(tuple(group) for group in result)


def test_permute_unique_all_same():
    assert permute_unique([1, 1]) == [[1, 1]]


def test_permute_unique_normal():
    assert to_sorted_lists(permute_unique([1, 1, 2])) == to_sorted_lists([[1, 1, 2], [1, 2, 1], [2, 1, 1]])


def test_large_six_ones_and_seven_twos():
    result = permute_unique([1] * 6 + [2] * 7)
    expected = sorted(tuple(1 if i in ones else 2 for i in range(13)) for ones in combinations(range(13), 6))
    assert to_sorted_lists(result) == expected
