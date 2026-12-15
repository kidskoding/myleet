from list_node import ListNode
from solution import modified_list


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


def test_modified_list_removes_matching():
    assert to_list(modified_list([1, 2, 3], build_list([1, 2, 3, 4, 5]))) == [4, 5]


def test_modified_list_removes_head():
    assert to_list(modified_list([1], build_list([1, 2, 1, 2, 1, 2]))) == [2, 2, 2]


def test_modified_list_removes_all():
    assert modified_list([1, 2], build_list([1, 2, 1])) is None


def test_modified_list_removes_none():
    assert to_list(modified_list([9], build_list([1, 2, 3]))) == [1, 2, 3]


def test_large_every_lookup_scans_far():
    n = 100_000
    nums = list(range(1, n))
    nodes = [ListNode(n if i % 2 == 0 else n - 1) for i in range(n)]
    for a, b in zip(nodes, nodes[1:]):
        a.next = b
    result = None
    try:
        result = modified_list(nums, nodes[0])
        assert to_list(result) == [n] * (n // 2)
    finally:
        # Pyodide frees a long chain recursively and crashes, so cut every link first.
        for node in nodes:
            node.next = None
        while result:
            result.next, result = None, result.next
