import random

from solution import prim_mst


def test_prim_mst_normal():
    adj = [
        [[1, 1], [2, 3]],
        [[0, 1], [2, 2], [3, 4]],
        [[0, 3], [1, 2], [3, 4]],
        [[1, 4], [2, 4]],
    ]
    assert prim_mst(4, adj) == 7


def test_prim_mst_disconnected():
    adj: list[list[list[int]]] = [[[1, 5]], [[0, 5]], []]
    assert prim_mst(3, adj) == -1


def test_prim_mst_single():
    assert prim_mst(1, [[]]) == 0


def test_large_random_tree_under_heavy_extras():
    for n, seed in ((9_000, 46), (8_500, 64)):
        rng = random.Random(seed)
        tree_weights = list(range(1, n))
        rng.shuffle(tree_weights)
        adj: list[list[list[int]]] = [[] for _ in range(n)]
        edges = [(v, rng.randrange(v), tree_weights[v - 1]) for v in range(1, n)]
        edges += [(*rng.sample(range(n), 2), n + rng.randint(1, n)) for _ in range(10_000 - len(edges))]
        for u, v, w in edges:
            adj[u].append([v, w])
            adj[v].append([u, w])
        assert sum(len(neighbors) for neighbors in adj) == 20_000
        assert prim_mst(n, adj) == sum(tree_weights)
