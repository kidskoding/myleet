from solution import xor_queries


def test_xor_queries_example_one():
    assert xor_queries([1, 3, 4, 8], [[0, 1], [1, 2], [0, 3], [3, 3]]) == [2, 7, 14, 8]


def test_xor_queries_example_two():
    assert xor_queries([4, 8, 2, 10], [[2, 3], [1, 3], [0, 0], [0, 3]]) == [8, 0, 4, 4]


def test_xor_queries_single_element():
    assert xor_queries([5], [[0, 0]]) == [5]


def test_xor_queries_no_queries():
    assert xor_queries([1, 2, 3], []) == []


def test_xor_queries_duplicates_cancel():
    assert xor_queries([7, 7, 7, 7], [[0, 1], [0, 2], [1, 3]]) == [0, 7, 7]


def test_large_wide_queries_over_consecutive_values():
    def xor_up_to(x: int) -> int:
        return [x, 1, x + 1, 0][x % 4] if x >= 0 else 0

    n = 30_000
    queries = [[i % 100, n - 1 - i % 97] for i in range(n)]
    expected = [xor_up_to(r + 1) ^ xor_up_to(left) for left, r in queries]
    assert xor_queries(list(range(1, n + 1)), queries) == expected
