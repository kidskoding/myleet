from solution import max_probability


def test_max_probability_normal_case():
    edges = [[0, 1], [1, 2], [0, 2]]
    succ_prob = [0.5, 0.5, 0.2]

    assert max_probability(3, edges, succ_prob, 0, 2) == 0.25


def test_max_probability_no_path():
    assert max_probability(3, [[0, 1]], [0.5], 0, 2) == 0.0


def test_large_long_road_with_worse_shortcuts():
    n = 20_000
    edges = []
    succ_prob = []
    for i in range(n - 2, -1, -1):
        edges.append([i, i + 1])
        succ_prob.append(0.5 if i % 1_000 == 999 else 1.0)
        if i + 2 < n:
            edges.append([i, i + 2])
            succ_prob.append(0.25)
    assert abs(max_probability(n, edges, succ_prob, 0, n - 1) / 0.5**19 - 1) < 1e-9
