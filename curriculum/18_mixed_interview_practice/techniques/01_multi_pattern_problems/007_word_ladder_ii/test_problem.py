from solution import find_ladders


def test_find_ladders_normal_case():
    word_list = ["hot", "dot", "dog", "lot", "log", "cog"]

    result = find_ladders("hit", "cog", word_list)

    assert sorted(tuple(path) for path in result) == sorted(
        tuple(path)
        for path in [
            ["hit", "hot", "dot", "dog", "cog"],
            ["hit", "hot", "lot", "log", "cog"],
        ]
    )


def test_find_ladders_no_path():
    assert find_ladders("hit", "cog", ["hot", "dot", "dog", "lot", "log"]) == []


def test_large_dense_word_graph():
    letters = "abcdefgh"
    word_list = [x + y + z for x in letters for y in letters for z in letters if x + y not in ("bb", "bc")]
    assert len(word_list) == 496
    result = find_ladders("aaa", "hhh", word_list)
    expected = {
        ("aaa", "haa", "hha", "hhh"),
        ("aaa", "haa", "hah", "hhh"),
        ("aaa", "aha", "hha", "hhh"),
        ("aaa", "aha", "ahh", "hhh"),
        ("aaa", "aah", "hah", "hhh"),
        ("aaa", "aah", "ahh", "hhh"),
    }
    assert len(result) == len(expected)
    assert {tuple(path) for path in result} == expected
