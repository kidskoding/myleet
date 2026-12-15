from solution import schedule_course


def test_schedule_course_normal():
    courses = [[100, 200], [200, 1300], [1000, 1250], [2000, 3200]]
    assert schedule_course(courses) == 3


def test_schedule_course_single():
    assert schedule_course([[1, 2]]) == 1


def test_schedule_course_none_fit():
    assert schedule_course([[3, 2], [4, 3]]) == 0


def test_large_shared_deadline_keeps_the_shortest_courses():
    courses = [[i % 50 + 1, 10_000] for i in range(50_000)]
    assert schedule_course(courses) == 4 * 1_000
