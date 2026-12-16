import type { APIRoute } from "astro";
import { buildCatalog } from "../lib/build-catalog";
import { companyHref, moduleHref, noteHref, problemHref, ROUTES } from "../lib/routes";

// Pages a search engine can read without an account. Personal screens (Today, Plan, Progress) stay out.
export const GET: APIRoute = ({ site }) => {
  const c = buildCatalog();
  const book = c.modules.filter((m) => !m.bank);
  const paths = [
    ROUTES.home,
    ROUTES.howItWorks,
    ROUTES.diagnostic,
    ROUTES.learn,
    ROUTES.companies,
    ROUTES.about,
    ROUTES.privacy,
    ROUTES.terms,
    ...book.map(moduleHref),
    ...c.guide.map((n) => noteHref(n.path)),
    ...book.flatMap((m) => m.notes.map((n) => noteHref(n.path))),
    ...c.playlists.map((p) => companyHref(p.id)),
    ...c.problems.map((p) => problemHref(p.id)),
  ];
  const urls = [...new Set(paths)].map((p) => `<url><loc>${new URL(p, site).href}</loc></url>`).join("");
  return new Response(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`, {
    headers: { "Content-Type": "application/xml; charset=utf-8" },
  });
};
