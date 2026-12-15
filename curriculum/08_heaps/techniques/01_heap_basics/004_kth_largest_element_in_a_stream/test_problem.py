from solution import KthLargest


def test_kth_largest_stream_basic():
    kth = KthLargest(3, [4, 5, 8, 2])
    assert kth.add(3) == 4
    assert kth.add(5) == 5
    assert kth.add(10) == 5
    assert kth.add(9) == 8
    assert kth.add(4) == 8


def test_kth_largest_stream_empty_initial():
    kth = KthLargest(1, [])
    assert kth.add(-3) == -3
    assert kth.add(-2) == -2


def test_large_many_adds_on_a_big_stream():
    for shift in range(0, 14_000, 1_000):
        nums = [(i * 7_919 + shift) % 20_001 - 10_000 for i in range(10_000)]
        ordered = sorted(nums) + [10_000]
        kth = KthLargest(len(nums), nums)
        for j in range(10_000):
            assert kth.add(10_000) == ordered[j + 1]
