import random

from solution import schedule_course


def test_schedule_course_normal():
    assert schedule_course([[100, 200], [200, 1300], [1000, 1250], [2000, 3200]]) == 3


def test_schedule_course_single_course_fits():
    assert schedule_course([[1, 2]]) == 1


def test_schedule_course_none_fit():
    assert schedule_course([[3, 2], [4, 3]]) == 0


def test_large_swaps_long_courses_for_short_ones():
    courses = [[1, 10_000] for _ in range(4_000)] + [[2, 10_000] for _ in range(46_000)]
    random.Random(3).shuffle(courses)
    assert schedule_course(courses) == 4_000 + 3_000
