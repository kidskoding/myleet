from solution import find_min_height_trees


def test_find_min_height_trees_normal_case():
    edges = [[1, 0], [1, 2], [1, 3]]

    assert sorted(find_min_height_trees(4, edges)) == [1]


def test_find_min_height_trees_single_node():
    assert find_min_height_trees(1, []) == [0]


def test_find_min_height_trees_two_centers():
    assert sorted(find_min_height_trees(6, [[3, 0], [3, 1], [3, 2], [3, 4], [5, 4]])) == [3, 4]


def test_large_caterpillar_tree():
    n, spine = 20_000, 401
    edges = [[i, i + 1] for i in range(spine - 1)]
    edges += [[1 + i % (spine - 2), i] for i in range(spine, n)]
    assert sorted(find_min_height_trees(n, edges)) == [spine // 2]
