from solution import walls_and_gates


def test_walls_and_gates_normal_case():
    inf = 2**31 - 1
    rooms = [
        [inf, -1, 0, inf],
        [inf, inf, inf, -1],
        [inf, -1, inf, -1],
        [0, -1, inf, inf],
    ]
    expected = [
        [3, -1, 0, 1],
        [2, 2, 1, -1],
        [1, -1, 2, -1],
        [0, -1, 3, 4],
    ]

    walls_and_gates(rooms)

    assert rooms == expected


def test_walls_and_gates_no_gates():
    inf = 2**31 - 1
    rooms = [[inf, inf], [inf, inf]]

    walls_and_gates(rooms)

    assert rooms == [[inf, inf], [inf, inf]]


def test_large_single_gate_in_corner():
    inf = 2**31 - 1
    n = 120
    rooms = [[inf] * n for _ in range(n)]
    rooms[0][0] = 0

    walls_and_gates(rooms)

    assert rooms == [[r + c for c in range(n)] for r in range(n)]


def test_large_grid_of_gates():
    inf = 2**31 - 1
    n, step = 180, 4
    rooms = [[0 if r % step == 0 and c % step == 0 else inf for c in range(n)] for r in range(n)]
    nearest = [min(abs(i - g) for g in range(0, n, step)) for i in range(n)]

    walls_and_gates(rooms)

    assert rooms == [[nearest[r] + nearest[c] for c in range(n)] for r in range(n)]
