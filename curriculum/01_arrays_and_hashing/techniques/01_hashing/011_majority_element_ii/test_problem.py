from solution import majority_element_ii


def test_majority_element_ii_one_winner():
    assert sorted(majority_element_ii([3, 2, 3])) == [3]


def test_majority_element_ii_single():
    assert sorted(majority_element_ii([1])) == [1]


def test_majority_element_ii_two_winners():
    assert sorted(majority_element_ii([1, 2])) == [1, 2]


def test_majority_element_ii_excludes_below_threshold():
    assert sorted(majority_element_ii([1, 1, 1, 3, 3, 2, 2, 2])) == [1, 2]


def test_large_two_winners_after_many_distinct_values():
    d = 16_665
    for a, b in ((10**9 - 1, 10**9 - 2), (-(10**9), 10**9), (0, 1), (-5, 123_456), (999, -999)):
        others = [v for v in range(-3 * d, 3 * d, 3) if v not in (a, b)][:d]
        nums = others + [a, b] * (d + 1)
        assert sorted(majority_element_ii(nums)) == sorted([a, b])


SPEED = {"expected": "O(n)", "growth": 1, "max_n": 49_997}


def speed_case(n: int):
    d = (n - 2) // 3
    nums = list(range(2, d + 2)) + [0, 1] * (d + 1)
    return lambda: majority_element_ii(nums)
