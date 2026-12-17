from solution import pivot_index


def test_pivot_index_normal():
    assert pivot_index([1, 7, 3, 6, 5, 6]) == 3


def test_pivot_index_no_pivot():
    assert pivot_index([1, 2, 3]) == -1


def test_pivot_index_at_start():
    assert pivot_index([2, 1, -1]) == 0


def test_large_pivot_is_the_last_index():
    m = 4_999
    for a in range(1, 1_000, 66):
        nums = [a, -a] * m + [a - 1_000]
        assert pivot_index(nums) == 2 * m


SPEED = {"expected": "O(n)", "growth": 1, "max_n": 9_999}


def speed_case(n: int):
    nums = [7, -7] * ((n - 1) // 2) + [-993]
    return lambda: pivot_index(nums)
