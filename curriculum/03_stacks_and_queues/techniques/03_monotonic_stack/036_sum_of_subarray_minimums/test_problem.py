from solution import sum_subarray_mins


def test_sum_subarray_mins_normal():
    assert sum_subarray_mins([3, 1, 2, 4]) == 17


def test_sum_subarray_mins_larger():
    assert sum_subarray_mins([11, 81, 94, 43, 3]) == 444


def test_sum_subarray_mins_equal_values_counted_once():
    assert sum_subarray_mins([2, 2]) == 6


def test_large_repeated_minimum():
    n = 100_000
    arr = [1, 2] * (n // 2)
    assert sum_subarray_mins(arr) == (n * (n + 1) // 2 + n // 2) % (10**9 + 7)
