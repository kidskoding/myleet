from solution import mincost_to_hire_workers


def test_mincost_to_hire_workers_normal():
    assert round(mincost_to_hire_workers([10, 20, 5], [70, 50, 30], 2), 5) == 105.0


def test_mincost_to_hire_workers_three_workers():
    cost = mincost_to_hire_workers([3, 1, 10, 10, 1], [4, 8, 2, 2, 7], 3)
    assert round(cost, 5) == 30.66667


def test_large_same_ratio_picks_the_smallest_qualities():
    n = 30_000
    quality = [i * 7_919 % 5_000 + 1 for i in range(n)]
    wage = quality[:]
    assert round(mincost_to_hire_workers(quality, wage, 6_000), 5) == 6 * (1_000 * 1_001 // 2)
