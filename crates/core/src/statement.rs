//! LeetCode statement HTML, tidied before it becomes markdown (the CLI and the Worker
//! both call this). Example values read as code: `Input: nums = [1,2]` instead of plain
//! lines that run together once rendered.

const IO_SPAN: &str = "<span class=\"example-io\">";
const CUSTOM_JUDGE: &str = "<strong>Custom Judge:</strong>";

/// Everything the CLI and the Worker do to statement HTML before it becomes markdown.
pub fn tidy(html: &str) -> String {
    // LeetCode pads some superscripts with zero-width spaces, and writes some labels with
    // the colon or a line break on the wrong side of the bold, which hides the label.
    let html = html
        .replace(['\u{200b}', '\u{feff}'], "")
        .replace("&#8203;", "")
        .replace("<b>", "<strong>")
        .replace("</b>", "</strong>")
        .replace("</strong><strong>", "")
        .replace(": \n</strong>", ":</strong>\n")
        .replace(":\n</strong>", ":</strong>\n")
        .replace(": </strong>", ":</strong> ")
        .replace("</strong>:", ":</strong>");
    examples_as_code(&superscripts(&subscripts(&drop_custom_judge(&html))))
}

/// Drops LeetCode's "Custom Judge" section: Java pseudocode for its own grader, which
/// means nothing here because the tests run locally in Python. The section runs from its
/// label to the paragraph that ends "will be accepted".
fn drop_custom_judge(html: &str) -> String {
    let Some(label) = html.find(CUSTOM_JUDGE) else {
        return html.to_string();
    };
    let start = html[..label].rfind("<p>").unwrap_or(label);
    let Some(accepted) = html[label..].find("accepted</strong>") else {
        return html.to_string();
    };
    let after = label + accepted;
    let end = html[after..]
        .find("</p>")
        .map_or(after, |i| after + i + "</p>".len());
    format!("{}{}", &html[..start], html[end..].trim_start())
}

/// `a<sub>i</sub>` reads as `a_i` (and `<sub>i+1</sub>` as `_(i+1)`), so the index survives
/// when the tag is dropped, in prose and in code alike.
fn subscripts(html: &str) -> String {
    let mut out = String::with_capacity(html.len());
    let mut rest = html;
    while let Some(i) = rest.find("<sub>") {
        let after = &rest[i + "<sub>".len()..];
        let Some(j) = after.find("</sub>") else {
            break;
        };
        out.push_str(&rest[..i]);
        let inner = strip_tags(&after[..j]);
        if inner.chars().all(char::is_alphanumeric) {
            out.push('_');
            out.push_str(&inner);
        } else {
            out.push_str("_(");
            out.push_str(&inner);
            out.push(')');
        }
        rest = &after[j + "</sub>".len()..];
    }
    out.push_str(rest);
    out
}

/// `10<sup>4</sup>` reads as `10^4` and `k<sup>th</sup>` as `k^th`, which the web app shows as
/// superscripts again. A superscript right after a code span moves inside it, so `i^th` stays
/// one token, and one with spaces is bracketed: `2^(32 - k)`.
fn superscripts(html: &str) -> String {
    let mut out = String::with_capacity(html.len());
    let mut rest = html;
    while let Some(i) = rest.find("<sup>") {
        let after = &rest[i + "<sup>".len()..];
        let Some(j) = after.find("</sup>") else {
            break;
        };
        out.push_str(&rest[..i]);
        rest = &after[j + "</sup>".len()..];
        let inner = strip_tags(&after[..j]);
        let inner = inner.trim();
        if inner.is_empty() {
            out.push_str(&after[..j]);
            continue;
        }
        let alone = out.ends_with("<code>") && rest.starts_with("</code>");
        if alone {
            out.truncate(out.len() - "<code>".len());
            rest = &rest["</code>".len()..];
        }
        let after_code = !alone && out.ends_with("</code>");
        if after_code {
            out.truncate(out.len() - "</code>".len());
        }
        out.push('^');
        if inner.contains(char::is_whitespace) && !(inner.starts_with('(') && inner.ends_with(')'))
        {
            out.push('(');
            out.push_str(inner);
            out.push(')');
        } else {
            out.push_str(inner);
        }
        if after_code {
            out.push_str("</code>");
        }
    }
    out.push_str(rest);
    out
}

/// Rewrites example blocks so each labelled line is its own paragraph and the Input and
/// Output values are inline code. Handles both of LeetCode's shapes: a `<pre>` of
/// `<strong>Label:</strong> value` lines, and `<span class="example-io">` values.
pub fn examples_as_code(html: &str) -> String {
    let html = io_spans_as_code(html);
    let mut out = String::with_capacity(html.len());
    let mut rest = html.as_str();
    while let Some(i) = rest.find("<pre>") {
        let after = &rest[i + "<pre>".len()..];
        let Some(j) = after.find("</pre>") else {
            break;
        };
        out.push_str(&rest[..i]);
        let inner = &after[..j];
        // A <pre> without labels (ASCII art, a grid) stays as it is.
        match labelled(inner) {
            Some(ps) => out.push_str(&ps),
            None => {
                out.push_str("<pre>");
                out.push_str(inner);
                out.push_str("</pre>");
            }
        }
        rest = &after[j + "</pre>".len()..];
    }
    out.push_str(rest);
    out
}

fn io_spans_as_code(html: &str) -> String {
    let mut out = String::with_capacity(html.len());
    let mut rest = html;
    while let Some(i) = rest.find(IO_SPAN) {
        let after = &rest[i + IO_SPAN.len()..];
        let Some(j) = after.find("</span>") else {
            break;
        };
        out.push_str(&rest[..i]);
        out.push_str("<code>");
        out.push_str(strip_tags(&after[..j]).trim());
        out.push_str("</code>");
        rest = &after[j + "</span>".len()..];
    }
    out.push_str(rest);
    out
}

/// `("Input:", "nums = [1]")` for a labelled example line. LeetCode sometimes leaves
/// "Explanation:" unbolded or misspells it ("Explaination:").
fn label(line: &str) -> Option<(&str, &str)> {
    let (name, value) = line
        .strip_prefix("<strong>")
        .and_then(|l| l.split_once("</strong>"))
        .or_else(|| {
            line.split_at_checked("Explanation:".len())
                .filter(|(n, _)| *n == "Explanation:")
        })?;
    let name = name.trim();
    if !name.ends_with(':') {
        return None;
    }
    let name = if name.starts_with("Expla") {
        "Explanation:"
    } else {
        name
    };
    Some((name, value.trim()))
}

/// One paragraph per `<strong>Label:</strong> value` line, the Input and Output values as
/// code. When a value runs onto more lines (a design problem's calls, a worked explanation)
/// the `<pre>` stays so its lines stay apart, with only tags inside code values dropped.
/// `None` when the block does not start with a label.
fn labelled(inner: &str) -> Option<String> {
    let lines: Vec<&str> = inner
        .lines()
        .map(str::trim)
        .filter(|l| !l.is_empty())
        .collect();
    label(lines.first()?)?;
    let one_line = lines.iter().all(|l| label(l).is_some());
    let mut out = String::from(if one_line { "" } else { "<pre>\n" });
    let mut code = false;
    for line in lines {
        let Some((name, value)) = label(line) else {
            out.push_str(&if code {
                strip_tags(line)
            } else {
                line.to_string()
            });
            out.push('\n');
            continue;
        };
        code = matches!(name, "Input:" | "Output:");
        let value = if code {
            strip_tags(value)
        } else {
            value.to_string()
        };
        out.push_str(&match (one_line, code) {
            (true, true) => format!("<p><strong>{name}</strong> <code>{value}</code></p>"),
            (true, false) => format!("<p><strong>{name}</strong> {value}</p>"),
            (false, _) if value.is_empty() => format!("<strong>{name}</strong>\n"),
            (false, _) => format!("<strong>{name}</strong> {value}\n"),
        });
    }
    if !one_line {
        out.push_str("</pre>");
    }
    Some(out)
}

fn strip_tags(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut in_tag = false;
    for c in s.chars() {
        match c {
            '<' => in_tag = true,
            '>' if in_tag => in_tag = false,
            _ if !in_tag => out.push(c),
            _ => {}
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn custom_judge_section_is_dropped() {
        let html = "<p>Return <code>k</code>.</p>\n<p><strong>Custom Judge:</strong></p>\n<p>The judge will test your solution with the following code:</p>\n<pre>\nint[] nums = [...];\n</pre>\n<p>If all assertions pass, then your solution will be <strong>accepted</strong>.</p>\n<p><strong class=\"example\">Example 1:</strong></p>";
        assert_eq!(
            tidy(html),
            "<p>Return <code>k</code>.</p>\n<p><strong class=\"example\">Example 1:</strong></p>"
        );
        let unfinished = "<p><strong>Custom Judge:</strong></p><p>No end.</p>";
        assert_eq!(tidy(unfinished), unfinished);
    }

    #[test]
    fn subscripts_keep_their_index() {
        assert_eq!(
            tidy(
                "<p><code>m</code><sub>0</sub>, <code>a<sub>i</sub></code> and x<sub>i+1</sub></p>"
            ),
            "<p><code>m</code>_0, <code>a_i</code> and x_(i+1)</p>"
        );
        assert_eq!(
            tidy(
                "<p><strong>Input:</strong> <span class=\"example-io\">a<sub>1</sub> = 2</span></p>"
            ),
            "<p><strong>Input:</strong> <code>a_1 = 2</code></p>"
        );
    }

    #[test]
    fn pre_examples_become_labelled_paragraphs_with_code_values() {
        let html = "<pre>\n<strong>Input:</strong> beginWord = &quot;hit&quot;, wordList = [&quot;hot&quot;]\n<strong>Output:</strong> 5\n<strong>Explanation: </strong>One sequence is &quot;hit&quot; -&gt; &quot;hot&quot;.\n</pre>";
        assert_eq!(
            tidy(html),
            "<p><strong>Input:</strong> <code>beginWord = &quot;hit&quot;, wordList = [&quot;hot&quot;]</code></p>\
             <p><strong>Output:</strong> <code>5</code></p>\
             <p><strong>Explanation:</strong> One sequence is &quot;hit&quot; -&gt; &quot;hot&quot;.</p>"
        );
    }

    #[test]
    fn multi_line_example_values_keep_their_pre_and_lines() {
        let snapshot = "<pre>\n<strong>Input:</strong> [&quot;SnapshotArray&quot;,&quot;snap&quot;]\n[[3],[]]\n<strong>Output:</strong> [null,0]\n<strong>Explanation: </strong>\nSnapshotArray snapshotArr = new SnapshotArray(3);\nsnapshotArr.snap();  // Take a snapshot, return snap_id = 0</pre>";
        assert_eq!(
            tidy(snapshot),
            "<pre>\n<strong>Input:</strong> [&quot;SnapshotArray&quot;,&quot;snap&quot;]\n[[3],[]]\n<strong>Output:</strong> [null,0]\n<strong>Explanation:</strong>\nSnapshotArray snapshotArr = new SnapshotArray(3);\nsnapshotArr.snap();  // Take a snapshot, return snap_id = 0\n</pre>"
        );
        let worked = "<pre>\n<strong>Input:</strong> nums = [7,<strong>1</strong>,5]\n<strong>Output:</strong> 20\nExplanation: (1, 2, 5) occurs 8 times;\n(1, 3, <b>4</b>) occurs 8 times.\n</pre>";
        assert_eq!(
            tidy(worked),
            "<pre>\n<strong>Input:</strong> nums = [7,1,5]\n<strong>Output:</strong> 20\n<strong>Explanation:</strong> (1, 2, 5) occurs 8 times;\n(1, 3, <strong>4</strong>) occurs 8 times.\n</pre>"
        );
        assert_eq!(
            tidy("<pre><strong>Output:</strong> 1\n<strong>Explaination:</strong> swap</pre>"),
            "<p><strong>Output:</strong> <code>1</code></p><p><strong>Explanation:</strong> swap</p>"
        );
        assert_eq!(
            tidy(
                "<pre><strong>Output</strong>: 1\n<strong>Explanation: \n</strong>One way:\n0 -&gt; 3</pre>"
            ),
            "<pre>\n<strong>Output:</strong> 1\n<strong>Explanation:</strong>\nOne way:\n0 -&gt; 3\n</pre>"
        );
    }

    #[test]
    fn superscripts_stay_one_token() {
        assert_eq!(
            tidy(
                "<code>1 &lt;= n &lt;= 10<sup>4</sup></code>, the k<sup>th</sup> and 2<sup>32 - k</sup>"
            ),
            "<code>1 &lt;= n &lt;= 10^4</code>, the k^th and 2^(32 - k)"
        );
        assert_eq!(
            tidy("the <code>i</code><sup>th</sup> query"),
            "the <code>i^th</code> query"
        );
        assert_eq!(
            tidy("the j<code><sup>th</sup></code> worker"),
            "the j^th worker"
        );
        assert_eq!(
            tidy(
                "the <code>i<sup>\u{200b}\u{200b}th</sup></code>\u{200b} user and n &lt;=<sup> </sup>26"
            ),
            "the <code>i^th</code> user and n &lt;= 26"
        );
        assert_eq!(tidy("2<sup>31"), "2<sup>31");
    }

    #[test]
    fn example_io_spans_become_code_and_unlabelled_pre_stays() {
        let html = "<p><strong>Input:</strong> <span class=\"example-io\">nums = [1,2]</span></p><pre>  1\n / \\\n2   3</pre>";
        assert_eq!(
            examples_as_code(html),
            "<p><strong>Input:</strong> <code>nums = [1,2]</code></p><pre>  1\n / \\\n2   3</pre>"
        );
    }
}
