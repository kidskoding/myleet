from solution import WeightedRandomPicker


def test_weighted_random_picker_single_weight():
    picker = WeightedRandomPicker([1])

    assert all(picker.pick_index() == 0 for _ in range(50))


def test_weighted_random_picker_respects_weights():
    picker = WeightedRandomPicker([1, 3])
    draws = [picker.pick_index() for _ in range(20000)]

    assert set(draws) == {0, 1}
    assert 0.70 < draws.count(1) / len(draws) < 0.80


def test_large_heavy_last_index():
    for n in (10_000, 9_900, 9_800):
        picker = WeightedRandomPicker([1] * (n - 1) + [n - 1])
        draws = [picker.pick_index() for _ in range(10_000)]

        assert min(draws) >= 0 and max(draws) == n - 1
        assert 0.47 < draws.count(n - 1) / len(draws) < 0.53
