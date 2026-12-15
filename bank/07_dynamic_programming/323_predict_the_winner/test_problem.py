from solution import predict_the_winner


def test_predict_the_winner_loses():
    assert predict_the_winner([1, 5, 2]) is False


def test_predict_the_winner_wins():
    assert predict_the_winner([1, 5, 233, 7]) is True


def test_predict_the_winner_single():
    assert predict_the_winner([5]) is True


def test_predict_the_winner_tie_counts_as_win():
    assert predict_the_winner([1, 1]) is True


def test_predict_the_winner_tie_after_optimal_play():
    assert predict_the_winner([1, 5, 2, 4, 6]) is True


def test_predict_the_winner_zeros():
    assert predict_the_winner([0, 0, 7, 0]) is True


def test_large_forced_to_expose_the_prize():
    for prize in (1, 100, 10**7):
        assert predict_the_winner([0] * 9 + [prize] + [0] * 9) is False
    for seed in range(1, 46):
        nums = [(seed * 7_919 * (i + 1)) % 10_007 for i in range(20)]
        assert predict_the_winner(nums) is True
