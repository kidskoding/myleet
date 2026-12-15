from solution import assign_tasks


def test_assign_tasks_normal():
    assert assign_tasks([3, 3, 2], [1, 2, 3, 2, 1, 2]) == [2, 2, 0, 2, 1, 2]


def test_assign_tasks_single_server():
    assert assign_tasks([5], [2, 1, 2, 4, 5, 2, 1]) == [0, 0, 0, 0, 0, 0, 0]


def test_large_servers_rotate_as_they_free_up():
    m = 30_000
    servers = [m - i for i in range(m)]
    tasks = [m] * (2 * m)
    assert assign_tasks(servers, tasks) == [m - 1 - j % m for j in range(2 * m)]
