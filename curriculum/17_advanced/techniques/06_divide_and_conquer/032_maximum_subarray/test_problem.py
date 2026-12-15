from solution import max_sub_array


def test_max_sub_array_normal():
    assert max_sub_array([-2, 1, -3, 4, -1, 2, 1, -5, 4]) == 6


def test_max_sub_array_all_negative():
    assert max_sub_array([-1]) == -1


def test_max_sub_array_all_positive():
    assert max_sub_array([2, 3, 4]) == 9


def test_large_positive_run_inside_negatives():
    n = 50_000
    nums = [-3] * n
    nums[10_000:10_500] = [2] * 500
    nums[40_000:40_400] = [3] * 400
    assert max_sub_array(nums) == 3 * 400
