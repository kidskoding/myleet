from solution import min_reorder


def test_min_reorder_normal_case():
    assert min_reorder(6, [[0, 1], [1, 3], [2, 3], [4, 0], [4, 5]]) == 3


def test_min_reorder_already_oriented():
    assert min_reorder(3, [[1, 0], [2, 0]]) == 0


def test_large_two_level_tree_with_mixed_directions():
    n, hubs = 50_000, 200
    connections = [[0, h] if h % 2 == 0 else [h, 0] for h in range(1, hubs + 1)]
    for i in range(hubs + 1, n):
        hub = i % hubs + 1
        connections.append([hub, i] if i % 3 == 0 else [i, hub])
    away = hubs // 2 + sum(1 for i in range(hubs + 1, n) if i % 3 == 0)
    assert min_reorder(n, connections) == away
