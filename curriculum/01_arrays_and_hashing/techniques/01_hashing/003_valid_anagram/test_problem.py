from solution import is_anagram


def test_is_anagram_true():
    assert is_anagram("anagram", "nagaram") is True


def test_is_anagram_false_different_lengths():
    assert is_anagram("rat", "car") is False


def test_is_anagram_empty_strings():
    assert is_anagram("", "") is True


def test_is_anagram_t_longer_with_repeat():
    assert is_anagram("ab", "aab") is False


def test_is_anagram_same_length_different_counts():
    assert is_anagram("aabb", "abbb") is False


def test_is_anagram_same_letters_wrong_multiplicity():
    assert is_anagram("aacc", "ccac") is False


def test_large_blocks_in_opposite_order():
    letters = "abcdefghijklmnopqrstuvwxyz"
    for shift in range(6):
        order = letters[shift:] + letters[:shift]
        s = "".join(c * (1_918 + shift) for c in order)
        t = s[::-1]
        assert is_anagram(s, t) is True
