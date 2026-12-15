from solution import min_days


def test_min_days_single_flower_bouquets():
    assert min_days([1, 10, 3, 10, 2], 3, 1) == 3


def test_min_days_impossible():
    assert min_days([1, 10, 3, 10, 2], 3, 2) == -1


def test_min_days_adjacent_requirement():
    assert min_days([7, 7, 7, 7, 12, 7, 7], 2, 3) == 12


def test_large_blocks_split_by_late_flowers():
    blocks, k = 10_000, 4
    bloom_day = []
    for j in range(blocks):
        top = ((j * 7_919) % blocks + 1) * 1_000
        if j:
            bloom_day.append(1_000_000_000)
        bloom_day += [top - 1 - j % 400, top - 500 - j % 300, top, top - 999 + j % 200]
    assert min_days(bloom_day, 5_000, k) == 5_000_000
