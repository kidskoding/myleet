from solution import summary_ranges


def test_summary_ranges_empty():
    assert summary_ranges([]) == []


def test_summary_ranges_single():
    assert summary_ranges([5]) == ["5"]


def test_summary_ranges_normal():
    assert summary_ranges([0, 1, 2, 4, 5, 7]) == ["0->2", "4->5", "7"]


def test_summary_ranges_all_consecutive():
    assert summary_ranges([1, 2, 3, 4]) == ["1->4"]


def test_summary_ranges_negatives_and_extremes():
    nums = [-(2**31), -(2**31) + 1, -1, 0, 1, 3, 2**31 - 1]
    assert summary_ranges(nums) == ["-2147483648->-2147483647", "-1->1", "3", "2147483647"]
