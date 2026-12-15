from solution import num_buses_to_destination


def test_num_buses_to_destination_normal_case():
    routes = [[1, 2, 7], [3, 6, 7]]

    assert num_buses_to_destination(routes, 1, 6) == 2


def test_num_buses_to_destination_same_start_and_target():
    assert num_buses_to_destination([[1, 2, 7]], 1, 1) == 0


def test_num_buses_to_destination_unreachable():
    assert num_buses_to_destination([[1, 2], [3, 4]], 1, 4) == -1


def test_large_chain_of_routes():
    buses, stops = 10, 10_000
    routes = [list(range(stops * i, stops * (i + 1) + 1)) for i in range(buses)]
    routes[-1].pop()
    assert num_buses_to_destination(routes, 1, stops * buses - 1) == buses
