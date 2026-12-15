from solution import MinStack


def test_min_stack_tracks_running_minimum():
    stack = MinStack()
    stack.push(-2)
    stack.push(0)
    stack.push(-3)
    assert stack.get_min() == -3
    stack.pop()
    assert stack.top() == 0
    assert stack.get_min() == -2


def test_min_stack_single_element():
    stack = MinStack()
    stack.push(5)
    assert stack.top() == 5
    assert stack.get_min() == 5


def test_min_stack_duplicate_minimum_survives_one_pop():
    stack = MinStack()
    stack.push(0)
    stack.push(1)
    stack.push(0)
    assert stack.get_min() == 0
    stack.pop()
    assert stack.get_min() == 0


def test_large_min_changes_on_every_pop():
    n = 7_500
    for t in range(16):
        low = -(2**31) + 1 + t * 268_000_000
        stack = MinStack()
        for i in range(n):
            stack.push(low + n - i)
            stack.push(low + n + i)
        for i in range(n - 1, n // 2 - 1, -1):
            assert stack.top() == low + n + i
            stack.pop()
            assert stack.get_min() == low + n - i
            stack.pop()
