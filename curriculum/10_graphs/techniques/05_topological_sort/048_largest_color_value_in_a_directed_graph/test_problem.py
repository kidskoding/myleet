from solution import largest_path_value


def test_largest_path_value_normal_case():
    assert largest_path_value("abaca", [[0, 1], [0, 2], [2, 3], [3, 4]]) == 3


def test_largest_path_value_cycle_returns_negative_one():
    assert largest_path_value("a", [[0, 0]]) == -1


def test_large_ladder_with_two_colors_per_step():
    layers = 200
    pairs = [(chr(97 + k % 3), "z" if k % 4 == 0 else chr(97 + (k + 1) % 3)) for k in range(layers)]
    colors = "".join(top + bottom for top, bottom in pairs)
    edges = [[2 * k + a, 2 * k + 2 + b] for k in range(layers - 1) for a in (0, 1) for b in (0, 1)]
    best = max(sum(color in pair for pair in pairs) for color in "abcz")
    assert largest_path_value(colors, edges) == best
