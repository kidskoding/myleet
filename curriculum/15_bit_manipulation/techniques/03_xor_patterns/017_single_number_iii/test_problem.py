from solution import single_number_iii


def test_single_number_iii_normal():
    assert sorted(single_number_iii([1, 2, 1, 3, 2, 5])) == [3, 5]


def test_single_number_iii_two_elements():
    assert sorted(single_number_iii([-1, 0])) == [-1, 0]


def test_large_many_pairs():
    for pair in ([-5, 100_000], [-(2**31), 2**31 - 1]):
        nums = list(range(1, 15_000)) * 2 + pair
        assert sorted(single_number_iii(nums)) == pair
