from solution import maximum_sum


def test_maximum_sum_example_one():
    assert maximum_sum([18, 43, 36, 13, 7]) == 54


def test_maximum_sum_no_pair():
    assert maximum_sum([10, 12, 19, 14]) == -1


def test_maximum_sum_same_digit_sum():
    assert maximum_sum([51, 71, 17, 42]) == 93


def test_maximum_sum_single():
    assert maximum_sum([5]) == -1


def test_maximum_sum_ties():
    assert maximum_sum([9, 18, 27]) == 45


def test_large_one_to_one_hundred_thousand():
    # Digit sum 45 is only 99999; digit sum 44 has 99998 and 99989.
    assert maximum_sum(list(range(1, 100_001))) == 99_998 + 99_989
