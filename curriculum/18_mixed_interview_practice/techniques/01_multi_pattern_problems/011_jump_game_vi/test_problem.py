from solution import max_result


def test_max_result_normal():
    assert max_result([1, -1, -2, 4, -7, 3], 2) == 7


def test_max_result_large_jumps():
    assert max_result([10, -5, -2, 4, 0, 3], 3) == 17


def test_max_result_all_negative_middle():
    assert max_result([1, -5, -20, 4, -1, 3, -6, -3], 2) == 0


def test_max_result_single_element():
    assert max_result([-4], 3) == -4


def test_large_wide_jumps():
    n, k = 100_000, 50_000
    nums = [i % 3 - 1 for i in range(n)]
    ones_inside = sum(1 for i in range(1, n - 1) if i % 3 == 2)
    assert max_result(nums, k) == nums[0] + nums[-1] + ones_inside
