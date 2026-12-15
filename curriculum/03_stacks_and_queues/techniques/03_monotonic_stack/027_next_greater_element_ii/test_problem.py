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
    n = 10_000
    for top, step in ((n, 1), (10**9, 200_000), (-5, 3), (0, 7)):
        nums = [top - step * i for i in range(n)]
        assert next_greater_elements(nums) == [-1] + [top] * (n - 1)
