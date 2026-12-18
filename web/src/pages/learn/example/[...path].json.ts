import type { APIRoute, GetStaticPaths } from "astro";
import { buildCatalog } from "../../../lib/build-catalog";
import { noteText } from "../../../lib/build-notes";
import { noteExample } from "../../../lib/note-example";

// One small file per note for Learn's Up next card: the note's lede and its key example.
export const getStaticPaths: GetStaticPaths = () => {
  const c = buildCatalog();
  const paths = new Set([...c.guide.map((g) => g.path), ...c.modules.filter((m) => !m.bank).flatMap((m) => m.notes.map((n) => n.path))]);
  return [...paths].map((path) => ({ params: { path: path.replace(/\.md$/, "") }, props: { path } }));
};

export const GET: APIRoute = ({ props }) => new Response(JSON.stringify(noteExample(noteText(props["path"] as string))), { headers: { "content-type": "application/json" } });
