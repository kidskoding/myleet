from solution import find_words


def test_find_words_normal():
    board = [
        ["o", "a", "a", "n"],
        ["e", "t", "a", "e"],
        ["i", "h", "k", "r"],
        ["i", "f", "l", "v"],
    ]
    assert sorted(find_words(board, ["oath", "pea", "eat", "rain"])) == ["eat", "oath"]


def test_find_words_no_match():
    assert find_words([["a", "b"], ["c", "d"]], ["abcb"]) == []


def test_find_words_cell_used_once_per_word():
    assert find_words([["a", "a"]], ["aaa", "aa"]) == ["aa"]


def test_large_many_words_share_a_dead_end_prefix():
    board = [["a"] * 5 for _ in range(5)]
    board[0][0] = "b"
    letters = "abcdefghijklmnopqrstuvwxyz"
    present = ["a", "aaaa", "aab", "ba", "baaaaa"]
    missing = ["a" * 7 + x + y + z for x in letters[2:8] for y in letters for z in letters]
    assert sorted(find_words(board, present + missing)) == sorted(present)
