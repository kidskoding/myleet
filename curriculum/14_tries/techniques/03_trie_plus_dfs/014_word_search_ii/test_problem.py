from solution import find_words


def test_find_words_normal_board():
    board = [
        ["o", "a", "a", "n"],
        ["e", "t", "a", "e"],
        ["i", "h", "k", "r"],
        ["i", "f", "l", "v"],
    ]
    words = ["oath", "pea", "eat", "rain"]
    assert set(find_words(board, words)) == {"oath", "eat"}


def test_find_words_no_matches():
    board = [["a", "b"], ["c", "d"]]
    words = ["xyz"]
    assert find_words(board, words) == []


def test_find_words_single_cell_board():
    board = [["a"]]
    words = ["a", "b"]
    assert find_words(board, words) == ["a"]


def test_large_many_words_sharing_a_prefix():
    letters = "bcdefghijklmnopqrstuvw"
    board = [["a"] * 12 for _ in range(12)]
    board[0][0] = "z"
    for k, ch in enumerate(letters):
        board[11 - k // 12][k % 12] = ch
    words = ["aaaaz" + x + y + z for x in letters for y in letters for z in letters][:10_000]
    words += ["aaaz", "zaaa", "bc"]
    assert set(find_words(board, words)) == {"aaaz", "zaaa", "bc"}
