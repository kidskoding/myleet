from solution import reorganize_string


def test_reorganize_string_possible():
    result = reorganize_string("aab")
    assert result in {"aba"}


def test_reorganize_string_impossible():
    assert reorganize_string("aaab") == ""


def test_reorganize_string_single_char():
    assert reorganize_string("a") == "a"


def assert_valid_arrangement(result: str, s: str) -> None:
    assert sorted(result) == sorted(s)
    assert all(result[i] != result[i + 1] for i in range(len(result) - 1))


def test_reorganize_string_three_letters():
    assert_valid_arrangement(reorganize_string("aaabbc"), "aaabbc")


def test_large_most_common_letter_fills_every_other_slot():
    s = "a" * 125 + "b" * 125 + "c" * 250
    assert_valid_arrangement(reorganize_string(s), s)
