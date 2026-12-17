from solution import majority_element


def test_majority_element_normal():
    assert majority_element([3, 2, 3]) == 3


def test_majority_element_longer():
    assert majority_element([2, 2, 1, 1, 1, 2, 2]) == 2


def test_majority_element_single():
    assert majority_element([1]) == 1


def test_large_majority_after_many_distinct_values():
    n = 24_999
    for winner in (10**9 - 1, -(10**9), 7, -123_456_789):
        nums = [v for v in range(-n, n, 2) if v != winner][:n] + [winner] * (n + 1)
        assert majority_element(nums) == winner


SPEED = {"expected": "O(n)", "growth": 1, "max_n": 49_999}


def speed_case(n: int):
    d = (n - 1) // 2
    nums = list(range(d)) + [d] * (n - d)
    return lambda: majority_element(nums)
