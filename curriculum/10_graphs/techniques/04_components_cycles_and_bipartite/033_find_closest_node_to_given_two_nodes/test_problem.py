from solution import closest_meeting_node


def test_closest_meeting_node_normal_case():
    assert closest_meeting_node([2, 2, 3, -1], 0, 1) == 2


def test_closest_meeting_node_no_meeting_node():
    assert closest_meeting_node([1, -1, -1], 0, 2) == -1


def test_closest_meeting_node_cycle_picks_smaller_index_on_tie():
    assert closest_meeting_node([1, 0], 0, 1) == 0


def test_closest_meeting_node_unreachable():
    assert closest_meeting_node([-1, -1], 0, 1) == -1
