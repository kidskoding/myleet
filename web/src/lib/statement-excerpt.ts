// The opening of a problem's statement as HTML, for questions that show a problem without
// its workspace (the diagnostic, pattern checks): the problem's own prompt first, as the
// workspace does, then LeetCode's statement, which only covers non-premium problems.
import { leetcodeSlug } from "../components/workspace/statement";
import { excerpt } from "./diagnostic";

async function json(url: string): Promise<{ prompt?: string; markdown?: string }> {
  const res = await fetch(url, { credentials: "same-origin" });
  return res.ok && (res.headers.get("content-type") ?? "").includes("json") ? await res.json() : {};
}

/** Rendered HTML, or "" when neither source has the statement. Never throws. */
export async function statementExcerpt(id: string, url: string): Promise<string> {
  try {
    const own = (await json(`/data/problems/${encodeURIComponent(id)}.json`)).prompt?.trim();
    const slug = leetcodeSlug(url);
    const md = own || (slug ? (await json(`/api/statement?slug=${encodeURIComponent(slug)}`)).markdown : "");
    const text = md ? excerpt(md) : "";
    if (!text) return "";
    const { renderMarkdown } = await import("../components/workspace/markdown");
    return renderMarkdown(text);
  } catch {
    return "";
  }
}
