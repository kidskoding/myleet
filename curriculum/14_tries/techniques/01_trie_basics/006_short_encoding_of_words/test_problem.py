from solution import minimum_length_encoding


def test_minimum_length_encoding_shares_suffixes():
    assert minimum_length_encoding(["time", "me", "bell"]) == 10


def test_minimum_length_encoding_single_word():
    assert minimum_length_encoding(["t"]) == 2


def test_minimum_length_encoding_duplicates():
    assert minimum_length_encoding(["me", "time", "me", "time"]) == 5


def test_large_many_words_with_shared_suffixes():
    to_letters = str.maketrans("0123456789", "abcdefghij")
    for base in range(0, 90_000, 2_500):
        words = [f"{i:05d}".translate(to_letters) for i in range(base, base + 1_800)]
        words += [f"{i:03d}".translate(to_letters) for i in range(200)]
        assert minimum_length_encoding(words) == 1_800 * 6
