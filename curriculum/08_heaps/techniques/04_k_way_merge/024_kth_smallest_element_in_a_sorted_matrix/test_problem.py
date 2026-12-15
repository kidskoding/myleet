from solution import kth_smallest


def test_kth_smallest_normal():
    assert kth_smallest([[1, 5, 9], [10, 11, 13], [12, 13, 15]], 8) == 13


def test_kth_smallest_first():
    assert kth_smallest([[1, 2], [3, 4]], 1) == 1


def test_kth_smallest_single_negative_cell():
    assert kth_smallest([[-5]], 1) == -5


def test_kth_smallest_last_with_duplicates():
    assert kth_smallest([[1, 2], [1, 3]], 4) == 3
