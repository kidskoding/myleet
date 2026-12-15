from solution import find_min_arrow_shots


def test_find_min_arrow_shots_empty():
    assert find_min_arrow_shots([]) == 0


def test_find_min_arrow_shots_single_balloon():
    assert find_min_arrow_shots([[1, 2]]) == 1


def test_find_min_arrow_shots_normal():
    assert find_min_arrow_shots([[10, 16], [2, 8], [1, 6], [7, 12]]) == 2


def test_find_min_arrow_shots_no_overlap():
    assert find_min_arrow_shots([[1, 2], [3, 4], [5, 6], [7, 8]]) == 4


def test_find_min_arrow_shots_touching_edges_share_an_arrow():
    assert find_min_arrow_shots([[1, 2], [2, 3], [3, 4], [4, 5]]) == 2


def test_large_many_separate_groups():
    groups = 40_000
    points = []
    for g in ((j * 7_919) % groups for j in range(groups)):
        x = 10 * g
        points.append([x - 3, x + 1])
        if g % 2 == 0:
            points.append([x - 1, x + 4])
    assert find_min_arrow_shots(points) == groups
