import random

from solution import distance_limited_paths_exist


def test_distance_limited_paths_exist_normal():
    edge_list = [[0, 1, 2], [1, 2, 4], [2, 0, 8], [1, 0, 16]]
    queries = [[0, 1, 2], [0, 2, 5]]

    assert distance_limited_paths_exist(3, edge_list, queries) == [False, True]


def test_distance_limited_paths_exist_single_edge():
    assert distance_limited_paths_exist(2, [[0, 1, 5]], [[0, 1, 10]]) == [True]


def test_distance_limited_paths_exist_limit_too_tight():
    assert distance_limited_paths_exist(2, [[0, 1, 5]], [[0, 1, 5]]) == [False]


def test_distance_limited_paths_exist_parallel_edges():
    edge_list = [[0, 1, 10], [0, 1, 3]]
    assert distance_limited_paths_exist(2, edge_list, [[0, 1, 4], [1, 0, 3]]) == [True, False]


def test_large_heap_shaped_tree():
    n = 20_000
    rng = random.Random(16)
    # Node x hangs under x // 2 by an edge of length x, so the longest edge between u and v is max(u, v).
    edge_list = [[x, x // 2, x] for x in range(2, n)]
    rng.shuffle(edge_list)
    queries = []
    for _ in range(20_000):
        u, v = rng.sample(range(1, n), 2)
        queries.append([u, v, rng.randint(1, n)])
    expected = [max(u, v) < limit for u, v, limit in queries]
    assert distance_limited_paths_exist(n, edge_list, queries) == expected
