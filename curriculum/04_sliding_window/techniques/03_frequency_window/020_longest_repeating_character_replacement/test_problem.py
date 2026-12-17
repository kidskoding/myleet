from solution import character_replacement


def test_character_replacement_single():
    assert character_replacement("A", 0) == 1


def test_character_replacement_normal():
    assert character_replacement("ABAB", 2) == 4


def test_character_replacement_normal_two():
    assert character_replacement("AABABBA", 1) == 4


def test_character_replacement_no_budget():
    assert character_replacement("ABBB", 0) == 3


def test_large_alternating_letters():
    assert character_replacement("AB" * 30_000, 15_000) == 30_001


SPEED = {"expected": "O(n)", "growth": 1, "max_n": 60_000}


def speed_case(n: int):
    s = "AB" * (n // 2)
    return lambda: character_replacement(s, n // 4)
