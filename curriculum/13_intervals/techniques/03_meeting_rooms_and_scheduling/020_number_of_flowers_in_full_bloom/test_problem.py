from solution import full_bloom_flowers


def test_full_bloom_flowers_normal():
    flowers = [[1, 6], [3, 7], [9, 12], [4, 13]]
    assert full_bloom_flowers(flowers, [2, 3, 7, 11]) == [1, 2, 2, 2]


def test_full_bloom_flowers_repeated_queries():
    assert full_bloom_flowers([[1, 10], [3, 3]], [3, 3, 2]) == [2, 2, 1]


def test_full_bloom_flowers_person_before_and_after_all():
    assert full_bloom_flowers([[5, 8]], [1, 5, 8, 9]) == [0, 1, 1, 0]


def test_large_sliding_bloom():
    n = 30_000
    length = 20_000
    flowers = [[i, i + length] for i in range(1, n + 1)]
    span = n + length + 100
    people = [(j * 7_919) % span + 1 for j in range(n)]
    expected = [max(0, min(n, t) - max(1, t - length) + 1) for t in people]
    assert full_bloom_flowers(flowers, people) == expected
