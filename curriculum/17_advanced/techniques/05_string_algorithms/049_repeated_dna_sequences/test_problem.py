from solution import find_repeated_dna_sequences


def test_find_repeated_dna_sequences_normal():
    s = "AAAAACCCCCAAAAACCCCCCAAAAAGGGTTT"
    assert sorted(find_repeated_dna_sequences(s)) == sorted(["AAAAACCCCC", "CCCCCAAAAA"])


def test_find_repeated_dna_sequences_all_a():
    assert find_repeated_dna_sequences("AAAAAAAAAAAAA") == ["AAAAAAAAAA"]


def test_find_repeated_dna_sequences_none():
    assert find_repeated_dna_sequences("ACGTACGTAC") == []


def test_find_repeated_dna_sequences_short():
    assert find_repeated_dna_sequences("AAAAACCCCC") == []


def de_bruijn_cycle(alphabet: str, order: int) -> str:
    k = len(alphabet)
    a = [0] * (k * order)
    digits: list[int] = []

    def extend(t: int, p: int) -> None:
        if t > order:
            if order % p == 0:
                digits.extend(a[1 : p + 1])
            return
        a[t] = a[t - p]
        extend(t + 1, p)
        for j in range(a[t - p] + 1, k):
            a[t] = j
            extend(t + 1, t)

    extend(1, 1)
    return "".join(alphabet[d] for d in digits)


def test_large_repeats_far_apart():
    block = de_bruijn_cycle("ACGT", 8)
    assert len(block) == 4**8
    tail = 34_000
    s = block + block[:tail]
    expected = sorted(s[i : i + 10] for i in range(tail - 9))
    assert len(set(expected)) == tail - 9
    assert sorted(find_repeated_dna_sequences(s)) == expected
