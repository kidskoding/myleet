from solution import count_paths


def test_count_paths_single_shortest():
    roads = [[0, 6, 7], [0, 1, 2], [1, 2, 3], [1, 3, 3], [6, 3, 3], [3, 5, 1], [6, 5, 1], [2, 5, 1], [0, 4, 5], [4, 6, 2]]
    assert count_paths(7, roads) == 4


def test_count_paths_single_node():
    assert count_paths(1, []) == 1


def test_count_paths_two_equal_routes():
    roads = [[0, 1, 1], [0, 2, 1], [1, 3, 1], [2, 3, 1]]
    assert count_paths(4, roads) == 2


def test_large_chain_of_diamonds():
    diamonds = 66
    n = 3 * diamonds + 1
    roads = [[0, n - 1, 10**9]]
    for d in range(diamonds):
        start = 3 * d
        roads += [[start, start + 1, 5], [start, start + 2, 5], [start + 1, start + 3, 5], [start + 2, start + 3, 5]]
    assert count_paths(n, roads) == pow(2, diamonds, 10**9 + 7)
