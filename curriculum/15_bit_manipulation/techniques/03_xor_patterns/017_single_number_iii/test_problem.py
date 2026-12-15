from solution import single_number_iii


def test_single_number_iii_normal():
    assert sorted(single_number_iii([1, 2, 1, 3, 2, 5])) == [3, 5]


def test_single_number_iii_two_elements():
    assert sorted(single_number_iii([-1, 0])) == [-1, 0]


def test_large_many_pairs():
    nums = list(range(1, 100_000)) * 2 + [-5, 100_000]
    assert sorted(single_number_iii(nums)) == [-5, 100_000]
