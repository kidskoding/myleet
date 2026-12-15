from solution import minimum_time


def test_minimum_time_normal_case():
    assert minimum_time(3, [[1, 3], [2, 3]], [3, 2, 5]) == 8


def test_minimum_time_no_relations():
    assert minimum_time(1, [], [5]) == 5


def test_large_ladder_of_paired_courses():
    layers = 200
    n = 2 * layers
    time = []
    for layer in range(layers):
        time += [layer % 5 + 1, layer * 3 % 7 + 1]
    relations = [[2 * layer + a, 2 * layer + 2 + b] for layer in range(layers - 1) for a in (1, 2) for b in (1, 2)]
    assert minimum_time(n, relations, time) == sum(max(time[2 * k], time[2 * k + 1]) for k in range(layers))
