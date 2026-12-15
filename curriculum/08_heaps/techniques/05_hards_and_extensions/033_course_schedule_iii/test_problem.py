from solution import schedule_course


def test_schedule_course_normal():
    courses = [[100, 200], [200, 1300], [1000, 1250], [2000, 3200]]
    assert schedule_course(courses) == 3


def test_schedule_course_single():
    assert schedule_course([[1, 2]]) == 1


def test_schedule_course_none_fit():
    assert schedule_course([[3, 2], [4, 3]]) == 0


def test_large_shared_deadline_keeps_the_shortest_courses():
    # With 10000 / lengths copies of each length, the shortest courses fill the 10000 days:
    # lengths 1..9 (9000 days) then 100 of length 10, or lengths 1..5 (7500 days) then 416 of length 6.
    for lengths, expected in ((50, 9 * 200 + 100), (20, 5 * 500 + 416)):
        courses = [[i % lengths + 1, 10_000] for i in range(10_000)]
        assert schedule_course(courses) == expected
