from solution import max_students


def test_max_students_normal():
    seats = [
        ["#", ".", "#", "#", ".", "#"],
        [".", "#", "#", "#", "#", "."],
        ["#", ".", "#", "#", ".", "#"],
    ]
    assert max_students(seats) == 4


def test_max_students_all_broken_seats():
    assert max_students([["#", "#"], ["#", "#"]]) == 0


def test_max_students_single_seat():
    assert max_students([["."]]) == 1


def test_max_students_single_column():
    assert max_students([["."], ["."], ["#"], ["."]]) == 3


def test_large_full_eight_by_eight_room():
    seats = [["."] * 8 for _ in range(8)]
    assert max_students(seats) == 32
