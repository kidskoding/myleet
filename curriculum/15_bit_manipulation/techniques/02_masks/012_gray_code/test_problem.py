from solution import gray_code


def assert_gray_code(codes: list[int], n: int) -> None:
    assert len(codes) == 1 << n
    assert codes[0] == 0
    assert sorted(codes) == list(range(1 << n))
    for a, b in zip(codes, codes[1:] + codes[:1]):
        assert (a ^ b).bit_count() == 1


def test_gray_code_two_bits():
    assert_gray_code(gray_code(2), 2)


def test_gray_code_one_bit():
    assert_gray_code(gray_code(1), 1)


def test_gray_code_three_bits():
    assert_gray_code(gray_code(3), 3)
