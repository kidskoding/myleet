from solution import alien_order


def test_alien_order_normal_case():
    assert alien_order(["wrt", "wrf", "er", "ett", "rftt"]) == "wertf"


def test_alien_order_invalid_ordering():
    assert alien_order(["z", "x", "z"]) == ""


def test_alien_order_longer_word_before_its_prefix():
    assert alien_order(["abc", "ab"]) == ""


def test_alien_order_single_word():
    assert alien_order(["zz"]) == "z"
