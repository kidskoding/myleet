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
    snaps = 50_000
    array = SnapshotArray(2)
    for snap_id in range(snaps):
        array.set(0, snap_id + 1)
        assert array.snap() == snap_id
    for step in range(snaps):
        snap_id = snaps // 4 + step % (snaps // 2)
        assert array.get(0, snap_id) == snap_id + 1
    assert array.get(1, snaps - 1) == 0
