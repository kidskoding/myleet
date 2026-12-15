from solution import partition_labels


def test_partition_labels_normal():
    assert partition_labels("ababcbacadefegdehijhklij") == [9, 7, 8]


def test_partition_labels_single_part():
    assert partition_labels("eccbbbbdec") == [10]


def test_partition_labels_single_character():
    assert partition_labels("a") == [1]


def test_partition_labels_all_distinct():
    assert partition_labels("abc") == [1, 1, 1]
