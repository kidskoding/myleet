from solution import SnapshotArray


def test_snapshot_array_reads_old_snapshot():
    array = SnapshotArray(3)
    array.set(0, 5)

    assert array.snap() == 0
    array.set(0, 6)
    assert array.get(0, 0) == 5


def test_snapshot_array_unset_index_is_zero():
    array = SnapshotArray(2)
    snap_id = array.snap()

    assert array.get(1, snap_id) == 0


def test_snapshot_array_last_set_before_snap_wins():
    array = SnapshotArray(1)
    array.set(0, 1)
    array.set(0, 2)

    assert array.snap() == 0
    assert array.get(0, 0) == 2


def test_large_long_history_on_one_index():
    snaps = 12_500
    for length, index in ((2, 0), (50_000, 49_999), (7, 3)):
        array = SnapshotArray(length)
        for snap_id in range(snaps):
            array.set(index, snap_id + 1)
            assert array.snap() == snap_id
        for step in range(2 * snaps - 1):
            snap_id = snaps // 4 + step % (snaps // 2)
            assert array.get(index, snap_id) == snap_id + 1
        assert array.get((index + 1) % length, snaps - 1) == 0
