from solution import employee_free_time


def test_employee_free_time_empty():
    assert employee_free_time([]) == []


def test_employee_free_time_normal():
    schedule = [[[1, 2], [5, 6]], [[1, 3]], [[4, 10]]]
    assert employee_free_time(schedule) == [[3, 4]]


def test_employee_free_time_no_gaps():
    schedule = [[[1, 5]], [[2, 3]], [[4, 6]]]
    assert employee_free_time(schedule) == []


def test_employee_free_time_single_employee():
    assert employee_free_time([[[1, 3], [6, 7], [9, 12]]]) == [[3, 6], [7, 9]]


def test_large_wide_overlapping_shifts():
    employees = 10
    blocks = 2_500
    spacing = 40_000
    schedule = [[[spacing * j + 1_000 * e, spacing * j + 30_000 + 1_000 * e] for j in range(blocks)] for e in range(employees)]
    expected = [[spacing * j + 39_000, spacing * (j + 1)] for j in range(blocks - 1)]
    assert employee_free_time(schedule) == expected
