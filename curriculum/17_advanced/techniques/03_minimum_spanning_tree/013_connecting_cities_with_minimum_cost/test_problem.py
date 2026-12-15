import random

from solution import min_cost_connecting_cities


def test_min_cost_connecting_cities_normal():
    connections = [[1, 2, 5], [1, 3, 6], [2, 3, 1]]
    assert min_cost_connecting_cities(3, connections) == 6


def test_min_cost_connecting_cities_disconnected():
    connections = [[1, 2, 3], [3, 4, 4]]
    assert min_cost_connecting_cities(4, connections) == -1


def test_min_cost_connecting_cities_single_city():
    assert min_cost_connecting_cities(1, []) == 0


def test_large_heavy_bridge_after_many_spare_roads():
    for n, bridge_at, seed in ((5_000, 4_950, 13), (5_200, 5_140, 31)):
        rng = random.Random(seed)
        left = list(range(1, bridge_at))
        right = list(range(bridge_at + 1, n))
        rng.shuffle(left)
        rng.shuffle(right)
        weights = left + [3 * n] + right
        connections = [[city, city + 1, weights[city - 1]] for city in range(1, n)]
        spare = [[a, b] for a in range(1, 72) for b in range(bridge_at - 70, bridge_at + 1)]
        for a, b in spare[: 10_000 - len(connections)]:
            connections.append([a, b, n + rng.randint(1, n)])
        assert len(connections) == 10_000
        rng.shuffle(connections)
        assert min_cost_connecting_cities(n, connections) == sum(weights)
