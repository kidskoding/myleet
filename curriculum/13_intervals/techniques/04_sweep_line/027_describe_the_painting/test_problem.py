from solution import split_painting


def test_split_painting_overlapping_segments():
    assert split_painting([[1, 4, 5], [4, 7, 7], [1, 7, 9]]) == [[1, 4, 14], [4, 7, 16]]


def test_split_painting_partial_overlap():
    segments = [[1, 7, 9], [6, 8, 15], [8, 10, 7]]
    assert split_painting(segments) == [[1, 6, 9], [6, 7, 24], [7, 8, 15], [8, 10, 7]]


def test_large_nested_segments():
    n = 20_000
    top = 100_000
    segments = [[1 + k, top - k, k + 1] for k in range(n)]
    expected = [[j, j + 1, j * (j + 1) // 2] for j in range(1, n)]
    expected.append([n, top - n + 1, n * (n + 1) // 2])
    expected += [[j, j + 1, (top - j) * (top - j + 1) // 2] for j in range(top - n + 1, top)]
    assert sorted(split_painting(segments)) == expected
