from solution import employee_free_time


def test_employee_free_time_normal():
    schedule = [[[1, 2], [5, 6]], [[1, 3]], [[4, 10]]]
    assert employee_free_time(schedule) == [[3, 4]]


def test_employee_free_time_no_gaps():
    schedule = [[[1, 5]], [[2, 6]]]
    assert employee_free_time(schedule) == []


def test_employee_free_time_single_employee():
    schedule = [[[1, 2], [4, 5], [7, 8]]]
    assert employee_free_time(schedule) == [[2, 4], [5, 7]]


def test_employee_free_time_touching_intervals_leave_no_gap():
    schedule = [[[1, 3], [6, 7]], [[3, 5]]]
    assert employee_free_time(schedule) == [[5, 6]]
