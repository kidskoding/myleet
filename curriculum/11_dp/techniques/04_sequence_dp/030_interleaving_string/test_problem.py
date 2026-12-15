from solution import is_interleave


def test_is_interleave_true():
    assert is_interleave("aabcc", "dbbca", "aadbbcbcac") is True


def test_is_interleave_false():
    assert is_interleave("aabcc", "dbbca", "aadbbbaccc") is False


def test_is_interleave_empty_all():
    assert is_interleave("", "", "") is True


def test_is_interleave_length_mismatch():
    assert is_interleave("a", "b", "abc") is False


def test_large_same_letter_dead_end():
    assert is_interleave("a" * 100, "a" * 100, "a" * 199 + "b") is False
