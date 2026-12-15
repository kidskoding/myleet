import random

from list_node import ListNode
from solution import sort_list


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


def test_sort_list_unsorted():
    assert to_list(sort_list(build_list([4, 2, 1, 3]))) == [1, 2, 3, 4]


def test_sort_list_with_negatives():
    assert to_list(sort_list(build_list([-1, 5, 3, 4, 0]))) == [-1, 0, 3, 4, 5]


def test_sort_list_empty():
    assert sort_list(None) is None


def test_sort_list_with_duplicates():
    assert to_list(sort_list(build_list([3, 1, 3, 2, 1]))) == [1, 1, 2, 3, 3]


def test_large_shuffled_values():
    n = 50_000
    values = list(range(-n // 2, n // 2))
    random.Random(148).shuffle(values)
    nodes = [ListNode(value) for value in values]
    for a, b in zip(nodes, nodes[1:]):
        a.next = b
    result = None
    try:
        result = sort_list(nodes[0])
        assert to_list(result) == list(range(-n // 2, n // 2))
    finally:
        # Pyodide frees a long chain recursively and crashes, so cut every link first.
        for node in nodes:
            node.next = None
        while result:
            result.next, result = None, result.next
