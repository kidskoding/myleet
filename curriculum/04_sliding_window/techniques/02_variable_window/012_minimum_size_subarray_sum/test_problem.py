from solution import min_sub_array_len


def test_min_sub_array_len_empty():
    assert min_sub_array_len(7, []) == 0


def test_min_sub_array_len_single_meets_target():
    assert min_sub_array_len(4, [4]) == 1


def test_min_sub_array_len_normal():
    assert min_sub_array_len(7, [2, 3, 1, 2, 4, 3]) == 2


def test_min_sub_array_len_no_valid_subarray():
    assert min_sub_array_len(100, [1, 2, 3]) == 0


def test_large_dense_block_in_the_middle():
    nums = [1] * 40_000 + [2] * 20_000 + [1] * 40_000
    assert min_sub_array_len(40_000, nums) == 20_000


SPEED = {"expected": "O(n)", "growth": 1, "max_n": 100_000}


def speed_case(n: int):
    nums = [i % 3 + 1 for i in range(n)]
    return lambda: min_sub_array_len(n, nums)
