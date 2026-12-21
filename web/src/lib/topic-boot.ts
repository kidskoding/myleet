export const TOPIC_HIDDEN = "The topic stays hidden until you finish";

/**
 * Hides the workspace crumb before first paint (inlined by Workspace.astro), keeping the topic
 * in `data-topic` for the result sheet's reveal. It runs as source text, so it uses no imports or
 * outer names; its condition matches `topicHidden` in practice-context.ts for practice mode.
 */
export function hideTopicAtBoot(crumb: { textContent: string | null; dataset: Record<string, string | undefined> }, search: string): void {
  const q = new URLSearchParams(search);
  const mode = q.get("mode");
  if (mode && mode !== "practice") return;
  if (q.get("check") !== "1" && !(q.get("company") && q.get("topic") !== "1")) return;
  crumb.dataset["topic"] = crumb.textContent ?? "";
  crumb.dataset["veiled"] = "";
  crumb.textContent = "The topic stays hidden until you finish";
}
