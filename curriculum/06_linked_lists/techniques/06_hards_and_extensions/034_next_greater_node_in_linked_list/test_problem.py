from list_node import ListNode
from solution import next_larger_nodes


def build_list(values: list[int]) -> ListNode | None:
    dummy = ListNode()
    curr = dummy
    for value in values:
        curr.next = ListNode(value)
        curr = curr.next
    return dummy.next


def test_next_larger_nodes_normal():
    assert next_larger_nodes(build_list([2, 1, 5])) == [5, 5, 0]


def test_next_larger_nodes_longer():
    assert next_larger_nodes(build_list([2, 7, 4, 3, 5])) == [7, 0, 5, 5, 0]


def test_next_larger_nodes_equal_values_are_not_larger():
    assert next_larger_nodes(build_list([4, 4, 4])) == [0, 0, 0]


def test_large_descending_then_one_peak():
    for n, top, peak in (
        (10_000, 10_000, 1_000_000_000),
        (10_000, 999_999_999, 1_000_000_000),
        (9_999, 50_000, 50_001),
        (9_000, 123_456, 999_999),
        (10_000, 20_000, 30_000),
        (9_500, 9_500, 9_501),
        (10_000, 777_777, 888_888),
    ):
        nodes = [ListNode(top - i) for i in range(n - 1)] + [ListNode(peak)]
        for a, b in zip(nodes, nodes[1:]):
            a.next = b
        try:
            assert next_larger_nodes(nodes[0]) == [peak] * (n - 1) + [0]
        finally:
            # Pyodide frees a long chain recursively and crashes, so cut every link first.
            for node in nodes:
                node.next = None
