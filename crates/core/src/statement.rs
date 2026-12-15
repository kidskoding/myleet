//! LeetCode statement HTML, tidied before it becomes markdown (the CLI and the Worker
//! both call this). Example values read as code: `Input: nums = [1,2]` instead of plain
//! lines that run together once rendered.

const IO_SPAN: &str = "<span class=\"example-io\">";
const CUSTOM_JUDGE: &str = "<strong>Custom Judge:</strong>";

/// Everything the CLI and the Worker do to statement HTML before it becomes markdown.
pub fn tidy(html: &str) -> String {
    examples_as_code(&subscripts(&drop_custom_judge(html)))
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

/// One paragraph per `<strong>Label:</strong>` line; continuation lines join the one
/// before. `None` when the block has no labels.
fn labelled(inner: &str) -> Option<String> {
    let mut paras: Vec<(bool, String, String)> = Vec::new();
    for line in inner.lines().map(str::trim).filter(|l| !l.is_empty()) {
        let label = line
            .strip_prefix("<strong>")
            .and_then(|l| l.split_once("</strong>"));
        match label {
            Some((name, value)) if name.ends_with(':') => {
                let code = matches!(name, "Input:" | "Output:");
                paras.push((code, name.to_string(), value.trim().to_string()));
            }
            _ => {
                let (_, _, value) = paras.last_mut()?;
                value.push(' ');
                value.push_str(line);
            }
        }
    }
    if paras.is_empty() {
        return None;
    }
    Some(
        paras
            .into_iter()
            .map(|(code, name, value)| {
                if code {
                    format!(
                        "<p><strong>{name}</strong> <code>{}</code></p>",
                        strip_tags(&value)
                    )
                } else {
                    format!("<p><strong>{name}</strong> {value}</p>")
                }
            })
            .collect(),
    )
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
        let html = "<pre>\n<strong>Input:</strong> beginWord = &quot;hit&quot;, wordList = [&quot;hot&quot;]\n<strong>Output:</strong> 5\n<strong>Explanation:</strong> One sequence is &quot;hit&quot; -&gt; &quot;hot&quot;,\nwhich is 2 words long.\n</pre>";
        assert_eq!(
            examples_as_code(html),
            "<p><strong>Input:</strong> <code>beginWord = &quot;hit&quot;, wordList = [&quot;hot&quot;]</code></p>\
             <p><strong>Output:</strong> <code>5</code></p>\
             <p><strong>Explanation:</strong> One sequence is &quot;hit&quot; -&gt; &quot;hot&quot;, which is 2 words long.</p>"
        );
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
