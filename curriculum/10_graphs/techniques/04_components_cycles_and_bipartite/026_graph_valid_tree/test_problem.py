from solution import valid_tree


def test_valid_tree_true():
    assert valid_tree(5, [[0, 1], [0, 2], [0, 3], [1, 4]]) is True


def test_valid_tree_cycle_false():
    assert valid_tree(5, [[0, 1], [1, 2], [2, 3], [1, 3], [1, 4]]) is False


def test_valid_tree_disconnected_false():
    assert valid_tree(4, [[0, 1], [2, 3]]) is False


def test_valid_tree_single_node():
    assert valid_tree(1, []) is True


def test_large_star_whose_last_edge_closes_a_cycle():
    for n in range(1_911, 2_001):
        edges = [[0, i] if i % 2 else [i, 0] for i in range(1, n - 1)]
        edges.append([n - 3, n - 2])
        assert valid_tree(n, edges) is False
