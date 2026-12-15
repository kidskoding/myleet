from solution import good_triplets


def test_good_triplets_example_one():
    assert good_triplets([2, 0, 1, 3], [0, 1, 2, 3]) == 1


def test_good_triplets_example_two():
    assert good_triplets([4, 0, 1, 3, 2], [4, 1, 0, 2, 3]) == 4


def test_good_triplets_identical_permutations():
    assert good_triplets([0, 1, 2, 3, 4], [0, 1, 2, 3, 4]) == 10


def test_good_triplets_reversed_permutations():
    assert good_triplets([0, 1, 2, 3], [3, 2, 1, 0]) == 0


def test_good_triplets_minimum_length():
    assert good_triplets([0, 1, 2], [0, 1, 2]) == 1


def test_large_two_blocks_swapped():
    n = 30_000
    m = 10_000
    nums1 = list(range(n))
    nums2 = list(range(m, n)) + list(range(m))

    def choose3(k: int) -> int:
        return k * (k - 1) * (k - 2) // 6

    assert good_triplets(nums1, nums2) == choose3(m) + choose3(n - m)
