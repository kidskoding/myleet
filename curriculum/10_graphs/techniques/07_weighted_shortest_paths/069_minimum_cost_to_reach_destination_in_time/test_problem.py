from solution import minimum_cost


def test_minimum_cost_normal_case():
    edges = [[0, 1, 10], [1, 2, 10], [2, 5, 10], [0, 3, 1], [3, 4, 10], [4, 5, 15]]
    passing_fees = [5, 1, 2, 20, 20, 3]

    assert minimum_cost(30, edges, passing_fees) == 11


def test_minimum_cost_no_valid_route():
    assert minimum_cost(5, [[0, 1, 10]], [0, 5]) == -1


def test_large_ladder_of_paired_cities():
    layers = 60
    fees = []
    for layer in range(layers):
        fees += [layer % 3 + 1, layer * 2 % 5 + 1]
    edges = [[2 * k + a, 2 * k + 2 + b, 1] for k in range(layers - 1) for a in (0, 1) for b in (0, 1)]
    middle = sum(min(fees[2 * k], fees[2 * k + 1]) for k in range(1, layers - 1))
    assert minimum_cost(2 * (layers - 1), edges, fees) == fees[0] + middle + fees[-1]
