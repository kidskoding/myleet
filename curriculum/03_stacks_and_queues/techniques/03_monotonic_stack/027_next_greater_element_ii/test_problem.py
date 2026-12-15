from solution import next_greater_elements


def test_next_greater_elements_circular_case():
    assert next_greater_elements([1, 2, 1]) == [2, -1, 2]


def test_next_greater_elements_single_element():
    assert next_greater_elements([5]) == [-1]


def test_next_greater_elements_empty():
    assert next_greater_elements([]) == []


def test_next_greater_elements_wraps_for_the_last_element():
    assert next_greater_elements([1, 2, 3, 4, 3]) == [2, 3, 4, -1, 4]


def test_large_strictly_decreasing_wraps_around():
    n = 100_000
    nums = list(range(n, 0, -1))
    assert next_greater_elements(nums) == [-1] + [n] * (n - 1)
