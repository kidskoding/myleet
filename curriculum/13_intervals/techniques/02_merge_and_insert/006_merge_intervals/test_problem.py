from solution import merge


def test_merge_empty():
    assert merge([]) == []


def test_merge_single_interval():
    assert merge([[1, 3]]) == [[1, 3]]


def test_merge_normal():
    assert merge([[1, 3], [2, 6], [8, 10], [15, 18]]) == [[1, 6], [8, 10], [15, 18]]


def test_merge_touching_intervals():
    assert merge([[1, 4], [4, 5]]) == [[1, 5]]


def test_merge_nested_and_unsorted():
    assert merge([[2, 3], [1, 10], [4, 5], [11, 12]]) == [[1, 10], [11, 12]]


def test_large_shuffled_pieces_join_into_blocks():
    blocks = 3_333
    pieces = []
    for i in range(blocks):
        s = 3 * i
        pieces += [(s, s), (s + 1, s + 1), (s, s + 1)]
    m = len(pieces)
    for stride in (7_919, 7_907, 7_901):
        intervals = [list(pieces[(j * stride) % m]) for j in range(m)]
        assert merge(intervals) == [[3 * i, 3 * i + 1] for i in range(blocks)]
