from solution import TreeAncestor


def test_tree_ancestor_example():
    t = TreeAncestor(7, [-1, 0, 0, 1, 1, 2, 2])
    assert t.get_kth_ancestor(3, 1) == 1
    assert t.get_kth_ancestor(5, 2) == 0
    assert t.get_kth_ancestor(6, 3) == -1


def test_tree_ancestor_chain():
    t = TreeAncestor(3, [-1, 0, 1])
    assert t.get_kth_ancestor(2, 1) == 1
    assert t.get_kth_ancestor(2, 2) == 0
    assert t.get_kth_ancestor(2, 3) == -1


def test_tree_ancestor_root():
    t = TreeAncestor(1, [-1])
    assert t.get_kth_ancestor(0, 1) == -1


def test_tree_ancestor_long_chain():
    t = TreeAncestor(5, [-1, 0, 1, 2, 3])
    assert t.get_kth_ancestor(4, 4) == 0
    assert t.get_kth_ancestor(4, 5) == -1


def test_large_deep_chain():
    n = 25_000
    t = TreeAncestor(n, [-1] + list(range(n - 1)))
    got = []
    expected = []
    for j in range(n):
        node = n - 1 - j % 100
        k = n - 1 - j % 300
        got.append(t.get_kth_ancestor(node, k))
        expected.append(node - k if node >= k else -1)
    assert got == expected
