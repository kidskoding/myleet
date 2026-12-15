from list_node import ListNode
from solution import get_intersection_node


def build_list(values: list[int]) -> ListNode | None:
    dummy = ListNode()
    curr = dummy
    for value in values:
        curr.next = ListNode(value)
        curr = curr.next
    return dummy.next


def node_at(head: ListNode | None, index: int) -> ListNode | None:
    for _ in range(index):
        head = head.next
    return head


def test_get_intersection_node_overlap():
    shared = build_list([8, 4, 5])
    head_a = build_list([4, 1])
    node_at(head_a, 1).next = shared
    head_b = build_list([5, 6, 1])
    node_at(head_b, 2).next = shared

    assert get_intersection_node(head_a, head_b) is shared


def test_get_intersection_node_no_overlap():
    head_a = build_list([2, 6, 4])
    head_b = build_list([1, 5])

    assert get_intersection_node(head_a, head_b) is None


def test_get_intersection_node_at_the_head():
    head = build_list([3, 1, 4])

    assert get_intersection_node(head, head) is head


def test_large_intersection_near_the_tail():
    len_a, len_b = 29_998, 29_000
    nodes = [ListNode(i % 1000 + 1) for i in range(len_a + len_b + 2)]
    tail_a, tail_b, shared = nodes[len_a - 1], nodes[-3], nodes[-2]
    for i in range(len(nodes) - 1):
        nodes[i].next = nodes[i + 1]
    tail_a.next = shared
    tail_b.next = shared
    try:
        assert get_intersection_node(nodes[0], nodes[len_a]) is shared
    finally:
        # Pyodide frees a long chain recursively and crashes, so cut every link first.
        for node in nodes:
            node.next = None
