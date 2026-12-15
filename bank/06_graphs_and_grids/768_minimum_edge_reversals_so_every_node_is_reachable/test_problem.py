from solution import min_edge_reversals


def test_min_edge_reversals_branching():
    assert min_edge_reversals(4, [[2, 0], [2, 1], [1, 3]]) == [1, 1, 0, 2]


def test_min_edge_reversals_path():
    assert min_edge_reversals(3, [[1, 2], [2, 0]]) == [2, 0, 1]


def test_min_edge_reversals_single_edge():
    assert min_edge_reversals(2, [[0, 1]]) == [0, 1]


def test_min_edge_reversals_star_pointing_in():
    assert min_edge_reversals(4, [[1, 0], [2, 0], [3, 0]]) == [3, 2, 2, 2]


def test_large_spider_with_alternating_leg_directions():
    legs, length = 300, 100
    edges = []
    expected = [legs // 2 * length]
    node = 1
    for leg in range(legs):
        prev = 0
        for depth in range(1, length + 1):
            if leg % 2 == 0:
                edges.append([prev, node])
                expected.append(expected[0] + depth)
            else:
                edges.append([node, prev])
                expected.append(expected[0] - depth)
            prev = node
            node += 1
    assert min_edge_reversals(node, edges) == expected
