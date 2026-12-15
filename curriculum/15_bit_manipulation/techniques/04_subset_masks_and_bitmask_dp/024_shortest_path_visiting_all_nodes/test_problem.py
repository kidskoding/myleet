from solution import shortest_path_length


def test_shortest_path_length_star_graph():
    assert shortest_path_length([[1, 2, 3], [0], [0], [0]]) == 4


def test_shortest_path_length_branching_tree():
    assert shortest_path_length([[1], [0, 2, 4], [1, 3], [2], [1, 5], [4]]) == 6


def test_shortest_path_length_single_node():
    assert shortest_path_length([[]]) == 0


def test_large_twelve_node_star():
    graph = [list(range(1, 12))] + [[0] for _ in range(11)]
    assert shortest_path_length(graph) == 20
