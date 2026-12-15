from solution import smallest_range


def test_smallest_range_normal():
    nums = [[4, 10, 15, 24, 26], [0, 9, 12, 20], [5, 18, 22, 30]]
    assert smallest_range(nums) == [20, 24]


def test_smallest_range_single_list():
    assert smallest_range([[1, 2, 3]]) == [1, 1]


def test_smallest_range_all_same_value():
    assert smallest_range([[1, 1], [1, 1]]) == [1, 1]


def test_large_tightest_range_is_the_last_block():
    k = 8_000
    blocks = 12
    nums: list[list[int]] = [[] for _ in range(k)]
    for block in range(blocks):
        base = -100_000 + block * (k + 2)
        last = block == blocks - 1
        for i in range(k):
            nums[i].append(base + i + (0 if last or i == 0 else 1))
    start = -100_000 + (blocks - 1) * (k + 2)
    assert smallest_range(nums) == [start, start + k - 1]
