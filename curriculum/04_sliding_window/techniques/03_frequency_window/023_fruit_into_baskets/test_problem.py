from solution import total_fruit


def test_total_fruit_single_tree():
    assert total_fruit([1]) == 1


def test_total_fruit_all_same_two_types():
    assert total_fruit([1, 2, 1]) == 3


def test_total_fruit_normal():
    assert total_fruit([0, 1, 2, 2]) == 3


def test_total_fruit_normal_two():
    assert total_fruit([1, 2, 3, 2, 2]) == 4


def test_large_two_long_runs_share_one_type():
    fruits = [0, 1] * 25_000 + [2, 1] * 25_000
    assert total_fruit(fruits) == 50_001


SPEED = {"expected": "O(n)", "growth": 1, "max_n": 100_000}


def speed_case(n: int):
    fruits = [0, 1] * (n // 4) + [2, 1] * (n // 4)
    return lambda: total_fruit(fruits)
