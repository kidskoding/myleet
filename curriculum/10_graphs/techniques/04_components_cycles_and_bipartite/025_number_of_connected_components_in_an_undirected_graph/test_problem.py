from solution import count_components


def test_count_components_two_components():
    assert count_components(5, [[0, 1], [1, 2], [3, 4]]) == 2


def test_count_components_no_edges():
    assert count_components(3, []) == 3


def test_count_components_single_node():
    assert count_components(1, []) == 1


def test_large_many_star_components():
    n, hubs = 40_000, 100
    edges = [[i, i % hubs] for i in range(hubs, n)]
    assert count_components(n, edges) == hubs
