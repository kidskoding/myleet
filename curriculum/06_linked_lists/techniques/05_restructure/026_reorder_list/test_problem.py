from list_node import ListNode
from solution import reorder_list


def build_list(values: list[int]) -> ListNode | None:
    dummy = ListNode()
    curr = dummy
    for value in values:
        curr.next = ListNode(value)
        curr = curr.next
    return dummy.next


def to_list(head: ListNode | None) -> list[int]:
    values = []
    while head:
        values.append(head.val)
        head = head.next
    return values


def test_reorder_list_even():
    head = build_list([1, 2, 3, 4])
    reorder_list(head)
    assert to_list(head) == [1, 4, 2, 3]


def test_reorder_list_odd():
    head = build_list([1, 2, 3, 4, 5])
    reorder_list(head)
    assert to_list(head) == [1, 5, 2, 4, 3]


def test_reorder_list_single_node():
    head = build_list([7])
    reorder_list(head)
    assert to_list(head) == [7]


def test_large_long_even_list():
    n = 50_000
    nodes = [ListNode(i % 1_000 + 1) for i in range(n)]
    for a, b in zip(nodes, nodes[1:]):
        a.next = b
    expected = []
    for i in range(n // 2):
        expected += [nodes[i], nodes[n - 1 - i]]
    try:
        reorder_list(nodes[0])
        walked = []
        node = nodes[0]
        while node and len(walked) <= n:
            walked.append(node)
            node = node.next
        assert walked == expected
    finally:
        # Pyodide frees a long chain recursively and crashes, so cut every link first.
        for node in nodes:
            node.next = None
