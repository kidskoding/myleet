import random

from solution import mst_cost


def test_mst_cost_normal():
    edges = [[0, 1, 1], [1, 2, 2], [0, 2, 3], [2, 3, 4]]
    assert mst_cost(4, edges) == 7


def test_mst_cost_disconnected():
    assert mst_cost(3, [[0, 1, 5]]) == -1


def test_mst_cost_single_node():
    assert mst_cost(1, []) == 0


def test_mst_cost_cycle_extra():
    edges = [[0, 1, 1], [1, 2, 1], [2, 0, 1], [0, 3, 5]]
    assert mst_cost(4, edges) == 7


def test_large_random_tree_under_heavy_extras():
    for n, seed in ((8_000, 45), (7_500, 54)):
        rng = random.Random(seed)
        tree_weights = list(range(1, n))
        rng.shuffle(tree_weights)
        edges = [[v, rng.randrange(v), tree_weights[v - 1]] for v in range(1, n)]
        for _ in range(10_000 - len(edges)):
            u, v = rng.sample(range(n), 2)
            edges.append([u, v, n + rng.randint(1, n)])
        rng.shuffle(edges)
        assert mst_cost(n, edges) == sum(tree_weights)
