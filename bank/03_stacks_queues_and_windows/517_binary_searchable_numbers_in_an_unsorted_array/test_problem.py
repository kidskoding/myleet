from solution import binary_searchable_numbers


def test_binary_searchable_numbers_single():
    assert binary_searchable_numbers([7]) == 1


def test_binary_searchable_numbers_example():
    assert binary_searchable_numbers([-1, 5, 2]) == 1


def test_binary_searchable_numbers_sorted():
    assert binary_searchable_numbers([1, 2, 3]) == 3


def test_binary_searchable_numbers_reversed():
    assert binary_searchable_numbers([3, 2, 1]) == 0


def test_binary_searchable_numbers_mixed():
    assert binary_searchable_numbers([2, 1, 3, 5, 4, 6]) == 2


def test_large_sorted_with_one_swap():
    n = 200_000
    nums = list(range(-100_000, -100_000 + n))
    mid = n // 2
    nums[mid], nums[mid + 1] = nums[mid + 1], nums[mid]
    assert binary_searchable_numbers(nums) == n - 2
