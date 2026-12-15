from solution import max_students


def test_max_students_normal():
    seats = [
        ["#", ".", "#", "#", ".", "#"],
        [".", "#", "#", "#", "#", "."],
        ["#", ".", "#", "#", ".", "#"],
    ]
    assert max_students(seats) == 4


def test_max_students_narrow_room():
    seats = [[".", "#"], ["#", "#"], ["#", "."], ["#", "#"], [".", "#"]]
    assert max_students(seats) == 3


def test_max_students_all_broken():
    assert max_students([["#", "#"], ["#", "#"]]) == 0


def test_large_full_eight_by_eight_room():
    assert max_students([["."] * 8 for _ in range(8)]) == 32
