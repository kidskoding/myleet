from solution import amount_painted


def test_amount_painted_overlapping():
    assert amount_painted([[1, 4], [4, 7], [5, 8]]) == [3, 3, 1]


def test_amount_painted_out_of_order():
    assert amount_painted([[1, 4], [5, 8], [4, 7]]) == [3, 3, 1]


def test_amount_painted_fully_repainted_area():
    assert amount_painted([[1, 5], [2, 4]]) == [4, 0]


def test_large_repainting_a_wide_wall():
    days = 30_000
    paint = [[2_000 * j, 2_000 * j + 1_000] for j in range(25)]
    paint.append([0, 50_000])
    paint += [[d % 1_000, 50_000 - d % 1_000] for d in range(days - len(paint))]
    expected = [1_000] * 25 + [25_000] + [0] * (days - 26)
    assert amount_painted(paint) == expected
