from solution import majority_element


def test_majority_element_normal():
    assert majority_element([3, 2, 3]) == 3


def test_majority_element_longer():
    assert majority_element([2, 2, 1, 1, 1, 2, 2]) == 2


def test_majority_element_single():
    assert majority_element([1]) == 1


def test_large_majority_after_many_distinct_values():
    n = 100_000
    nums = list(range(n)) + [10**9 - 1] * (n + 1)
    assert majority_element(nums) == 10**9 - 1
