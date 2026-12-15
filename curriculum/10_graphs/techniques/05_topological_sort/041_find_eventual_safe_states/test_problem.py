from solution import eventual_safe_nodes


def test_eventual_safe_nodes_normal_case():
    graph = [[1, 2], [2, 3], [5], [0], [5], [], []]

    assert eventual_safe_nodes(graph) == [2, 4, 5, 6]


def test_eventual_safe_nodes_no_unsafe_nodes():
    graph = [[], [], []]

    assert eventual_safe_nodes(graph) == [0, 1, 2]


def test_large_layered_dag_with_a_few_doors_into_a_cycle():
    layers, width = 133, 75
    loop = layers * width
    graph = [[] for _ in range(loop + 2)]
    for layer in range(layers - 1):
        for j in range(width):
            nxt = (layer + 1) * width
            graph[layer * width + j] = sorted([nxt + j, nxt + (j + 1) % width, nxt + (j + 7) % width])
    graph[loop] = [loop + 1]
    graph[loop + 1] = [loop]
    for j in range(0, width, 10):
        graph[j].append(loop)
    unsafe = set(range(0, width, 10)) | {loop, loop + 1}
    assert eventual_safe_nodes(graph) == [u for u in range(loop + 2) if u not in unsafe]
