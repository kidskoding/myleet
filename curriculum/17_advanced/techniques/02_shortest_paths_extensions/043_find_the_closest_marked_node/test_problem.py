from solution import minimum_distance


def test_minimum_distance_normal():
    edges = [[0, 1, 1], [1, 2, 3], [2, 3, 2], [0, 3, 4]]
    assert minimum_distance(4, edges, 0, [2, 3]) == 4


def test_minimum_distance_one_reachable():
    edges = [[0, 1, 2], [0, 2, 4], [1, 3, 1], [2, 3, 3], [3, 4, 2]]
    assert minimum_distance(5, edges, 1, [0, 4]) == 3


def test_minimum_distance_unreachable():
    edges = [[0, 1, 1], [1, 2, 3], [2, 3, 2]]
    assert minimum_distance(4, edges, 3, [0, 1]) == -1


def test_large_costly_direct_roads_listed_first():
    stages, tail = 20, 440
    edges = []
    for i in range(stages):
        node, detour = 2 * i, 2 * i + 1
        edges += [[node, node + 2, 2 ** (stages - 1 - i) + 2], [node, detour, 1], [detour, node + 2, 1]]
    start = 2 * stages
    edges += [[start + j, start + j + 1, 1] for j in range(tail)]
    n = start + tail + 1
    assert minimum_distance(n, edges, 0, [n - 1, 2 * stages - 1]) == 2 * stages - 1
