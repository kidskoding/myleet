from solution import highest_peak


def test_highest_peak_normal_case():
    assert highest_peak([[0, 1], [0, 0]]) == [[1, 0], [2, 1]]


def test_highest_peak_all_water():
    assert highest_peak([[0, 0], [0, 0]]) == [[0, 0], [0, 0]]


def test_highest_peak_every_cell_is_water():
    assert highest_peak([[1, 1], [1, 1]]) == [[0, 0], [0, 0]]


def test_large_single_water_cell_in_corner():
    m, n = 120, 150
    is_water = [[0] * n for _ in range(m)]
    is_water[m - 1][n - 1] = 1
    assert highest_peak(is_water) == [[(m - 1 - r) + (n - 1 - c) for c in range(n)] for r in range(m)]
