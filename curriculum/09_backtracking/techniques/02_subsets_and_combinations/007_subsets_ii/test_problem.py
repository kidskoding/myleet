from solution import subsets_with_dup


def to_sorted_sets(result: list[list[int]]) -> list[tuple[int, ...]]:
    return sorted(tuple(sorted(group)) for group in result)


def test_subsets_with_dup_normal():
    assert to_sorted_sets(subsets_with_dup([1, 2, 2])) == to_sorted_sets([[], [1], [2], [1, 2], [2, 2], [1, 2, 2]])


def test_subsets_with_dup_all_same():
    assert to_sorted_sets(subsets_with_dup([2, 2])) == to_sorted_sets([[], [2], [2, 2]])


def test_large_ten_values_of_two_kinds():
    for low in range(-10, 10):
        for high in range(low + 1, 11):
            for count in range(1, 10):
                nums = [high] * (10 - count) + [low] * count
                expected = sorted((low,) * a + (high,) * b for a in range(count + 1) for b in range(11 - count))
                assert to_sorted_sets(subsets_with_dup(nums)) == expected
