//! Which curriculum modules each bank topic folder draws on, so a dream company's bank
//! problem can follow the techniques the learner is working on. Keys and values are
//! catalog ids: folder names without their `NN_` prefix.

/// Curriculum module ids a bank topic covers; empty for a topic not in the table.
pub fn curriculum_modules(bank_topic: &str) -> &'static [&'static str] {
    match bank_topic {
        "arrays_and_strings" => &["arrays_and_hashing", "two_pointers"],
        "hashing_and_counting" => &["arrays_and_hashing"],
        "stacks_queues_and_windows" => &["stacks_and_queues", "sliding_window"],
        "searching_and_sorting" => &["binary_search"],
        "linked_lists_and_trees" => &["linked_lists", "trees"],
        "graphs_and_grids" => &["graphs"],
        "dynamic_programming" => &["dp"],
        "greedy_and_intervals" => &["greedy_algorithms", "intervals"],
        // Design problems are classes built on hash maps, stacks and queues, and heaps.
        "design" => &["arrays_and_hashing", "stacks_and_queues", "heaps"],
        "math_and_bits" => &["bit_manipulation", "math_geometry"],
        _ => &[],
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const BANK_TOPICS: [&str; 10] = [
        "arrays_and_strings",
        "hashing_and_counting",
        "stacks_queues_and_windows",
        "searching_and_sorting",
        "linked_lists_and_trees",
        "graphs_and_grids",
        "dynamic_programming",
        "greedy_and_intervals",
        "design",
        "math_and_bits",
    ];

    const MODULES: [&str; 17] = [
        "arrays_and_hashing",
        "two_pointers",
        "stacks_and_queues",
        "sliding_window",
        "binary_search",
        "linked_lists",
        "trees",
        "heaps",
        "backtracking",
        "graphs",
        "dp",
        "greedy_algorithms",
        "intervals",
        "tries",
        "bit_manipulation",
        "math_geometry",
        "advanced",
    ];

    #[test]
    fn every_bank_topic_mapped() {
        for topic in BANK_TOPICS {
            let mods = curriculum_modules(topic);
            assert!(!mods.is_empty(), "{topic} maps to nothing");
            for m in mods {
                assert!(MODULES.contains(m), "{topic} maps to unknown module {m}");
            }
        }
        assert!(curriculum_modules("nope").is_empty());
    }
}
