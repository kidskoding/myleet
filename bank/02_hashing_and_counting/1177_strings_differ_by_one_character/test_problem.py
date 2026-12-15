from solution import differ_by_one


def test_differ_by_one_found():
    assert differ_by_one(["abcd", "acbd", "aacd"]) is True


def test_differ_by_one_not_found():
    assert differ_by_one(["ab", "cd", "yz"]) is False


def test_differ_by_one_later_pair():
    assert differ_by_one(["abcd", "cccc", "abyd", "abab"]) is True


def test_differ_by_one_single_word():
    assert differ_by_one(["abc"]) is False


def test_differ_by_one_length_one():
    assert differ_by_one(["a", "b"]) is True


def test_differ_by_one_two_differences():
    assert differ_by_one(["abcd", "abdc"]) is False


def test_large_only_the_last_pair_differs_by_one():
    n = 10_000

    def code(i: int) -> str:
        letters = []
        for _ in range(5):
            i, r = divmod(i, 20)
            letters.append(chr(ord("a") + r))
        half = "".join(letters)
        return half + half

    words = [code(i) for i in range(n - 1)]
    words.append("z" + words[-1][1:])
    assert differ_by_one(words) is True
    assert differ_by_one(words[:-1]) is False
