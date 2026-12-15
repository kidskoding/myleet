from solution import is_bipartite


def test_is_bipartite_true():
    assert is_bipartite([[1, 3], [0, 2], [1, 3], [0, 2]]) is True


def test_is_bipartite_false():
    assert is_bipartite([[1, 2, 3], [0, 2], [0, 1, 3], [0, 2]]) is False


def test_is_bipartite_no_edges():
    assert is_bipartite([[], []]) is True


def test_is_bipartite_odd_cycle_in_second_component():
    assert is_bipartite([[1], [0], [3, 4], [2, 4], [2, 3]]) is False
