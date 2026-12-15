from solution import min_eating_speed


def test_min_eating_speed_basic():
    assert min_eating_speed([3, 6, 7, 11], 8) == 4


def test_min_eating_speed_exact_pile_count():
    assert min_eating_speed([30, 11, 23, 4, 20], 5) == 30


def test_min_eating_speed_generous_hours():
    assert min_eating_speed([30, 11, 23, 4, 20], 6) == 23


def test_min_eating_speed_single_pile():
    assert min_eating_speed([5], 1) == 5


def test_min_eating_speed_plenty_of_hours():
    assert min_eating_speed([3, 6, 7, 11], 1_000_000_000) == 1


def test_large_speed_far_from_both_ends():
    speed = 123_457
    multiples = [(i * 5) % 7 + 1 for i in range(10_000)]
    piles = [speed * c for c in multiples]
    assert min_eating_speed(piles, sum(multiples)) == speed
