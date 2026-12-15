from solution import can_finish


def test_can_finish_true():
    assert can_finish(2, [[1, 0]]) is True


def test_can_finish_cycle_false():
    assert can_finish(2, [[1, 0], [0, 1]]) is False


def test_can_finish_no_prerequisites():
    assert can_finish(3, []) is True


def test_large_layered_prerequisites():
    layers, width = 250, 96
    prerequisites = []
    for layer in range(1, layers):
        for j in range(width):
            course = layer * width + j
            below = (layer - 1) * width
            prerequisites += [[course, below + j], [course, below + (j + 1) % width]]
    assert can_finish(layers * width, prerequisites) is True
