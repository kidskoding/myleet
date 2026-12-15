from solution import shortest_path_length


def test_shortest_path_length_normal_case():
    assert shortest_path_length([[1, 2, 3], [0], [0], [0]]) == 4


def test_shortest_path_length_two_nodes():
    assert shortest_path_length([[1], [0]]) == 1


def test_shortest_path_length_single_node():
    assert shortest_path_length([[]]) == 0


def test_large_star_with_twelve_nodes():
    n = 12
    graph = [list(range(1, n))] + [[0] for _ in range(1, n)]
    assert shortest_path_length(graph) == 2 * (n - 1) - 2
