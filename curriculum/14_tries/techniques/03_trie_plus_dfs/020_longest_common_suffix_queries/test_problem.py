from solution import string_indices


def test_string_indices_shortest_wins_on_tie():
    assert string_indices(["abcd", "bcd", "xbcd"], ["cd", "bcd", "xyz"]) == [1, 1, 1]


def test_string_indices_longest_common_suffix():
    container = ["abcdefgh", "poiuygh", "ghghgh"]
    assert string_indices(container, ["gh", "acbfgh", "acbfegh"]) == [2, 0, 2]


def test_large_many_containers_and_queries():
    to_letters = str.maketrans("0123456789", "abcdefghij")
    tails = [f"{i:04d}".translate(to_letters) for i in range(10_000)]
    container = ["a" + tail + "wxyz" for tail in tails]
    queries = ["z" + tail + "wxyz" for tail in tails[::-1]] + ["zzzz"] * 100
    assert string_indices(container, queries) == list(range(9_999, -1, -1)) + [0] * 100
