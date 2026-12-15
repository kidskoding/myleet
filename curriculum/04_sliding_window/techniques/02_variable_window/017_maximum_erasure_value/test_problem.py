from solution import maximum_unique_subarray


def test_maximum_unique_subarray_normal():
    assert maximum_unique_subarray([4, 2, 4, 5, 6]) == 17


def test_maximum_unique_subarray_repeating():
    assert maximum_unique_subarray([5, 2, 1, 2, 5, 2, 1, 2, 5]) == 8


def test_maximum_unique_subarray_all_duplicates():
    assert maximum_unique_subarray([3, 3, 3]) == 3


def test_large_repeating_run_of_distinct_values():
    nums = list(range(1, 10_001)) * 10
    assert maximum_unique_subarray(nums) == 10_000 * 10_001 // 2
