from solution import critical_connections


def test_critical_connections_single_bridge():
    result = critical_connections(4, [[0, 1], [1, 2], [2, 0], [1, 3]])
    assert sorted(sorted(edge) for edge in result) == [[1, 3]]


def test_critical_connections_lone_edge():
    result = critical_connections(2, [[0, 1]])
    assert sorted(sorted(edge) for edge in result) == [[0, 1]]


def test_large_triangles_hanging_off_a_hub():
    blocks = 2_500
    n = 1 + 3 * blocks
    connections = []
    for k in range(blocks):
        a, b, c = 3 * k + 1, 3 * k + 2, 3 * k + 3
        connections += [[0, a], [a, b], [b, c], [c, a]]

    result = critical_connections(n, connections)

    assert sorted(sorted(edge) for edge in result) == [[0, 3 * k + 1] for k in range(blocks)]
