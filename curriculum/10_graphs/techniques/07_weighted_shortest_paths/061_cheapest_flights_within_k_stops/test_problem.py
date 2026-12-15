from solution import find_cheapest_price


def test_find_cheapest_price_normal_case():
    flights = [[0, 1, 100], [1, 2, 100], [0, 2, 500]]

    assert find_cheapest_price(3, flights, 0, 2, 1) == 200


def test_find_cheapest_price_no_valid_route():
    assert find_cheapest_price(3, [[0, 1, 100]], 0, 2, 1) == -1


def test_large_every_forward_flight_with_square_prices():
    n, k = 100, 10
    flights = [[a, b, (b - a) ** 2] for a in range(n) for b in range(a + 1, n)]
    hops = k + 1
    assert find_cheapest_price(n, flights, 0, n - 1, k) == hops * ((n - 1) // hops) ** 2
