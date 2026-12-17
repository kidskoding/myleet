from solution import find_duplicates


def test_find_duplicates_normal():
    assert sorted(find_duplicates([4, 3, 2, 7, 8, 2, 3, 1])) == [2, 3]


def test_find_duplicates_single_element():
    assert find_duplicates([1]) == []


def test_find_duplicates_empty():
    assert find_duplicates([]) == []


def test_find_duplicates_no_repeats():
    assert find_duplicates([3, 1, 2]) == []


def test_large_every_even_value_repeats():
    m = 66_666
    nums = list(range(1, m + 1)) + list(range(m, 0, -2))
    assert sorted(find_duplicates(nums)) == list(range(2, m + 1, 2))


SPEED = {"expected": "O(n)", "growth": 1, "max_n": 99_999}


def speed_case(n: int):
    m = n * 2 // 3
    nums = list(range(1, m + 1)) + list(range(m, 0, -2))
    return lambda: find_duplicates(nums)
