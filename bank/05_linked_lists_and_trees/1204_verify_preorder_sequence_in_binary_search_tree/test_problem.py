from solution import verify_preorder


def test_verify_preorder_valid():
    assert verify_preorder([5, 2, 1, 3, 6]) is True


def test_verify_preorder_invalid():
    assert verify_preorder([5, 2, 6, 1, 3]) is False


def test_verify_preorder_single():
    assert verify_preorder([7]) is True


def test_verify_preorder_increasing_chain():
    assert verify_preorder([1, 2, 3, 4]) is True


def test_verify_preorder_decreasing_chain():
    assert verify_preorder([4, 3, 2, 1]) is True


def test_verify_preorder_violates_ancestor_bound():
    assert verify_preorder([4, 2, 3, 1]) is False


def test_verify_preorder_deep_valid():
    assert verify_preorder([8, 5, 1, 7, 10, 12]) is True


def test_large_long_spines():
    n = 10_000
    for top in (n, n - 1, n - 2):
        assert verify_preorder(list(range(top, 0, -1))) is True
        assert verify_preorder(list(range(1, top + 1))) is True
    assert verify_preorder([n // 2] + list(range(n // 2 + 1, n + 1)) + [1]) is False
