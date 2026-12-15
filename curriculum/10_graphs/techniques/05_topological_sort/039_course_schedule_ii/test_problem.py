from solution import find_order


def test_find_order_normal_case():
    assert find_order(2, [[1, 0]]) == [0, 1]


def test_find_order_cycle_returns_empty():
    assert find_order(2, [[1, 0], [0, 1]]) == []


def test_find_order_no_prerequisites():
    assert sorted(find_order(3, [])) == [0, 1, 2]


def test_large_layered_prerequisites():
    for width in range(20, 120, 6):
        layers = 2_000 // width
        n = layers * width
        prerequisites = []
        for layer in range(1, layers):
            for j in range(width):
                course = layer * width + j
                below = (layer - 1) * width
                prerequisites += [[course, below + (j + step) % width] for step in (0, 1, 3, 7)]

        order = find_order(n, prerequisites)

        assert sorted(order) == list(range(n))
        position = {course: i for i, course in enumerate(order)}
        assert all(position[b] < position[a] for a, b in prerequisites)
