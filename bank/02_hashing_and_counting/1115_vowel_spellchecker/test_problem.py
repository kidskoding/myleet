from solution import spellchecker


def test_spellchecker_example():
    wordlist = ["KiTe", "kite", "hare", "Hare"]
    queries = ["kite", "Kite", "KiTe", "Hare", "HARE", "Hear", "hear", "keti", "keet", "keto"]
    assert spellchecker(wordlist, queries) == ["kite", "KiTe", "KiTe", "Hare", "hare", "", "", "KiTe", "", "KiTe"]


def test_spellchecker_case_only():
    assert spellchecker(["yellow"], ["YellOw"]) == ["yellow"]


def test_spellchecker_first_case_match_wins():
    assert spellchecker(["ab", "AB"], ["Ab"]) == ["ab"]


def test_spellchecker_exact_beats_case_match():
    assert spellchecker(["Ab", "ab"], ["ab"]) == ["ab"]


def test_spellchecker_vowel_swap():
    assert spellchecker(["bat", "bet"], ["BIT"]) == ["bat"]


def test_spellchecker_no_match():
    assert spellchecker(["abc"], ["abcd", "xyz", "bc"]) == ["", "", ""]


def test_large_every_query_needs_the_vowel_rule():
    consonants = "bcdfghjklmnpqrstvwxz"
    n = 5_000

    def word(i: int) -> str:
        letters = []
        for _ in range(3):
            i, r = divmod(i, 20)
            letters.append(consonants[r] + "a")
        return "".join(letters)

    wordlist = [word(i) for i in range(n)]
    for vowel in "eiou" * 4:
        queries = [w.replace("a", vowel).upper() for w in reversed(wordlist)]
        assert spellchecker(wordlist, queries) == wordlist[::-1]
