import random

from solution import min_cost_to_supply_water


def test_min_cost_to_supply_water_normal():
    wells = [1, 2, 2]
    pipes = [[1, 2, 1], [2, 3, 1]]
    assert min_cost_to_supply_water(3, wells, pipes) == 3


def test_min_cost_to_supply_water_no_pipes_needed():
    assert min_cost_to_supply_water(2, [1, 1], []) == 2


def test_min_cost_to_supply_water_single_house():
    assert min_cost_to_supply_water(1, [5], []) == 5


def test_large_one_cheap_well_feeds_a_long_pipeline():
    n = 6_000
    rng = random.Random(14)
    pipe_costs = list(range(1, n))
    rng.shuffle(pipe_costs)
    wells = [1] + [10**5] * (n - 1)
    pipes = [[house, house + 1, pipe_costs[house - 1]] for house in range(1, n)]
    for _ in range(10_000 - len(pipes)):
        a, b = sorted(rng.sample(range(1, n + 1), 2))
        pipes.append([a, b, n + rng.randint(1, n)])
    rng.shuffle(pipes)
    assert min_cost_to_supply_water(n, wells, pipes) == 1 + sum(pipe_costs)
