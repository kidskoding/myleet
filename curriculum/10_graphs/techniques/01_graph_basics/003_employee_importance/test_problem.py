from solution import Employee, get_importance


def test_get_importance_with_subordinates():
    employees = [
        Employee(1, 5, [2, 3]),
        Employee(2, 3, []),
        Employee(3, 3, []),
    ]

    assert get_importance(employees, 1) == 11


def test_get_importance_leaf_employee():
    employees = [Employee(1, 5, [2, 3]), Employee(2, 3, []), Employee(3, 3, [])]

    assert get_importance(employees, 2) == 3


def test_large_wide_company_listed_bottom_up():
    n = 2_000
    for managers in (1, 2, 5, 10, 20, 50, 100, 150, 200, 300, 400, 500):
        subordinates: list[list[int]] = [[] for _ in range(n + 1)]
        subordinates[1] = list(range(2, managers + 2))
        for i in range(managers + 2, n + 1):
            subordinates[2 + i % managers].append(i)
        employees = [Employee(i, i % 201 - 100, subordinates[i]) for i in range(n, 0, -1)]
        assert get_importance(employees, 1) == sum(i % 201 - 100 for i in range(1, n + 1))
