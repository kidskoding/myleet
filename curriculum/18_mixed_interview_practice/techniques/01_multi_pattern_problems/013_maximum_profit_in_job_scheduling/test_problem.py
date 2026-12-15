from solution import job_scheduling


def test_job_scheduling_normal():
    assert job_scheduling([1, 2, 3, 3], [3, 4, 5, 6], [50, 10, 40, 70]) == 120


def test_job_scheduling_longer():
    start = [1, 2, 3, 4, 6]
    end = [3, 5, 10, 6, 9]
    assert job_scheduling(start, end, [20, 20, 100, 70, 60]) == 150


def test_job_scheduling_back_to_back_jobs_allowed():
    assert job_scheduling([1, 2, 3], [2, 3, 4], [5, 6, 7]) == 18


def test_large_overlapping_jobs():
    n, length = 500, 70
    starts = list(range(1, n + 1))
    ends = [start + length for start in starts]
    assert job_scheduling(starts, ends, starts) == sum(range(n, 0, -length))
