from list_node import ListNode
from solution import num_components


def build_list(values: list[int]) -> ListNode | None:
    dummy = ListNode()
    curr = dummy
    for value in values:
        curr.next = ListNode(value)
        curr = curr.next
    return dummy.next


def test_num_components_two_runs():
    assert num_components(build_list([0, 1, 2, 3]), [0, 1, 3]) == 2


def test_num_components_single_run():
    assert num_components(build_list([0, 1, 2, 3, 4]), [0, 3, 1, 4]) == 2


def test_num_components_all_selected():
    assert num_components(build_list([1, 2, 3]), [1, 2, 3]) == 1


def test_num_components_none_selected():
    assert num_components(build_list([1, 2, 3]), []) == 0


def test_large_long_runs_split_by_missing_values():
    for n in (10_000, 9_999, 9_900, 9_500):
        for gap in (1_000, 777, 2_500, 500, 5_000, 1_234):
            nodes = [ListNode(value) for value in range(n)]
            for a, b in zip(nodes, nodes[1:]):
                a.next = b
            nums = [value for value in range(n - 1, -1, -1) if value % gap != gap - 1]
            try:
                assert num_components(nodes[0], nums) == -(-n // gap)
            finally:
                # Pyodide frees a long chain recursively and crashes, so cut every link first.
                for node in nodes:
                    node.next = None
