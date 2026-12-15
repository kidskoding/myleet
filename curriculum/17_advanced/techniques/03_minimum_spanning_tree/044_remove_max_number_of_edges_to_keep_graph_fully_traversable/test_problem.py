import random

from solution import max_num_edges_to_remove


def test_max_num_edges_to_remove_normal():
    edges = [[3, 1, 2], [3, 2, 3], [1, 1, 3], [1, 2, 4], [1, 1, 2], [2, 3, 4]]
    assert max_num_edges_to_remove(4, edges) == 2


def test_max_num_edges_to_remove_impossible():
    edges = [[3, 1, 2], [3, 2, 3], [1, 1, 4], [2, 1, 4]]
    assert max_num_edges_to_remove(4, edges) == 0


def test_max_num_edges_to_remove_disconnected():
    edges = [[3, 2, 3], [1, 1, 2], [2, 3, 4]]
    assert max_num_edges_to_remove(4, edges) == -1


def test_large_shared_pairs_linked_separately():
    n = 10_000
    rng = random.Random(44)
    edges = [[3, 2 * i - 1, 2 * i] for i in range(1, n // 2 + 1)]
    edges += [[1, 2 * i, 2 * i + 1] for i in range(1, n // 2)]
    edges += [[2, 2 * i, 2 * i + 1] for i in range(1, n // 2)]
    needed = len(edges)
    seen = {(t, min(u, v), max(u, v)) for t, u, v in edges}
    while len(seen) < needed + 10_000:
        t, u, v = rng.randint(1, 2), *rng.sample(range(1, n + 1), 2)
        if (t, min(u, v), max(u, v)) not in seen:
            seen.add((t, min(u, v), max(u, v)))
            edges.append([t, u, v])
    rng.shuffle(edges)
    assert max_num_edges_to_remove(n, edges) == len(edges) - needed
