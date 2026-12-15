from solution import find_in_mountain_array


class _ArrayBackedMountain:
    """Concrete stand-in for the MountainArray interface the problem hands you."""

    def __init__(self, values: list[int]) -> None:
        self.values = values

    def get(self, index: int) -> int:
        return self.values[index]

    def length(self) -> int:
        return len(self.values)


def test_find_in_mountain_array_on_ascent():
    mountain = _ArrayBackedMountain([1, 2, 3, 4, 5, 3, 1])
    assert find_in_mountain_array(3, mountain) == 2


def test_find_in_mountain_array_missing():
    mountain = _ArrayBackedMountain([0, 1, 2, 4, 2, 1])
    assert find_in_mountain_array(3, mountain) == -1


def test_find_in_mountain_array_only_on_descent():
    mountain = _ArrayBackedMountain([1, 5, 2])
    assert find_in_mountain_array(2, mountain) == 2


class _CountingMountain(_ArrayBackedMountain):
    """Counts get calls: the problem judges more than 100 of them as a wrong answer."""

    def __init__(self, values: list[int]) -> None:
        super().__init__(values)
        self.get_calls = 0

    def get(self, index: int) -> int:
        self.get_calls += 1
        return super().get(index)


def test_large_mountain_within_100_get_calls():
    values = [3 * i for i in range(7001)] + [21_000 - 3 * d + 1 for d in range(1, 3000)]
    for target, expected in ((15_000, 5000), (15_001, 9000), (21_000, 7000), (15_002, -1)):
        mountain = _CountingMountain(values)
        assert find_in_mountain_array(target, mountain) == expected
        assert mountain.get_calls <= 100
