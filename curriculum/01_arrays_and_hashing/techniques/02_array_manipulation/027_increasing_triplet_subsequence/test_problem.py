from solution import increasing_triplet


def test_increasing_triplet_sorted():
    assert increasing_triplet([1, 2, 3, 4, 5]) is True


def test_increasing_triplet_descending():
    assert increasing_triplet([5, 4, 3, 2, 1]) is False


def test_increasing_triplet_out_of_order():
    assert increasing_triplet([2, 1, 5, 0, 4, 6]) is True


def test_increasing_triplet_all_equal():
    assert increasing_triplet([1, 1, 1]) is False


def test_increasing_triplet_first_resets_after_the_pair():
    assert increasing_triplet([20, 100, 10, 12, 5, 13]) is True


def test_large_rising_pairs_that_never_chain():
    n = 200_000
    nums = []
    for base in range(n, 0, -2):
        nums += [base, base + 1]
    assert increasing_triplet(nums) is False


SPEED = {"expected": "O(n)", "growth": 1, "max_n": 200_000}


def speed_case(n: int):
    nums = []
    for base in range(n, 0, -2):
        nums += [base, base + 1]
    return lambda: increasing_triplet(nums)
