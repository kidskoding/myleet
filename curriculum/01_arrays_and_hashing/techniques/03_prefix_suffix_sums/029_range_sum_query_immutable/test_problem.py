from solution import NumArray


def test_num_array_sum_range_normal():
    num_array = NumArray([-2, 0, 3, -5, 2, -1])
    assert num_array.sum_range(0, 2) == 1
    assert num_array.sum_range(2, 5) == -1
    assert num_array.sum_range(0, 5) == -3


def test_num_array_sum_range_single_element():
    num_array = NumArray([7])
    assert num_array.sum_range(0, 0) == 7


def test_large_many_wide_queries():
    n = 10_000
    queries = [(i % 1_000, n - 1 - (i * 7) % 1_000) for i in range(10_000)]
    for step in range(1, 17):
        start = -100_000 if step % 2 else 100_000
        delta = step if step % 2 else -step
        num_array = NumArray([start + delta * i for i in range(n)])
        results = [num_array.sum_range(left, right) for left, right in queries]
        expected = [(right - left + 1) * start + delta * (left + right) * (right - left + 1) // 2 for left, right in queries]
        assert results == expected


SPEED = {"expected": "O(1) per query", "growth": 1, "max_n": 10_000}


def speed_case(n: int):
    nums = [(i * 7919) % 200_001 - 100_000 for i in range(n)]
    queries = [(i % 10, n - 1 - i % 10) for i in range(n)]

    def run():
        num_array = NumArray(nums)
        for left, right in queries:
            num_array.sum_range(left, right)

    return run
