from solution import successful_pairs


def test_successful_pairs_normal():
    assert successful_pairs([5, 1, 3], [1, 2, 3, 4, 5], 7) == [4, 0, 3]


def test_successful_pairs_higher_threshold():
    assert successful_pairs([3, 1, 2], [8, 5, 8], 16) == [2, 0, 2]


def test_successful_pairs_every_pair_succeeds():
    assert successful_pairs([2, 3], [4, 5, 6], 1) == [3, 3]


def test_large_many_spells_and_potions():
    n = m = 100_000
    spells = [(i * 7919) % n + 1 for i in range(n)]
    potions = list(range(m, 0, -1))
    success = 5_000_000_000
    expected = [max(0, m - (success + s - 1) // s + 1) for s in spells]
    assert successful_pairs(spells, potions, success) == expected
