---
name: refresh-company
description: "Re-research one company's practice set from public interview reports. Use when the user types /refresh-company <slug>, asks whether a company's problems are accurate or up to date, or adds a new company set."
allowed_tools:
  - Read
  - Write
  - Edit
  - Glob
  - Grep
  - Bash
  - WebSearch
  - WebFetch
  - Skill
---

# Refresh a company set

Takes one or more slugs (`google`, `skydio`). Each one ends with an updated
`playlists/NNN_<slug>.toml` and `tools/playlists/research/<slug>.md`, and a
summary for the user. The reports are for our own research: never show them, their
count, or the date on the site.

## Steps

1. Read the playlist and its research file, if it has one. Reports already listed
   there still count.
2. Search for new reports from the last two years. Run all three search skills every
   time: `firecrawl-deep-research` (PracHub interview experiences, Taro, LeetCode
   Discuss, Glassdoor, 1point3acres), `last30days` (the newest Reddit posts), and
   `agent-reach` (forums the others can't open). Read the newest
   reports first, and open each page before counting it.
   Tell the user which skills found nothing or failed.
3. Write the research file in the format of `tools/playlists/research/google.md`:
   a topic table that counts each problem once, a `## Reports` list with date and
   place, and a `## Conclusion`. List the pages you rejected and why.
4. Set `checked` to today and list the report links in `reports`, each with its date
   and place as a comment. With no usable report, set `checked` and leave `reports` out.
5. Change `focus` and the entries only when at least 5 reports name what was asked in
   live coding. Put the reported problems first, then fill in with the same topics. With
   fewer, keep the list unless its problems contradict its own `focus`.
6. Run `cargo run -- validate`, `python3 tools/playlists/audit.py <out.json>`, and
   `just export`.
7. Show the user the old and new focus, the problems added and removed, and the
   links behind them. Say how many problems a report names and how many are filler,
   and how many reports are from the last 12 months. Stop there: a push to master deploys, so commit only on a yes.

## What counts as a report

A page where a candidate describes their own interview at this company. Generated
guides, question banks, company career pages, and prep-course articles don't count.
A page of many reviews counts as one link.

Only live coding rounds shape the list. Leave out online assessments, take-homes,
system design, and behavioral rounds. Prefer reports from the United States, and write
the place next to any other.

## One list per company

Every company has one list for all levels, led by the problems reports name most often.
Don't split it into intern, new grad, and experienced lists: most reports don't say the
level.

## Gotchas

- **Every problem on a list is a real LeetCode problem.** When a report describes a question
  in its own words, use the LeetCode problem that asks the same thing, or the closest one.
  Never add a made-up problem. Check LeetCode Discuss first for reports.
- **Read the reports yourself; don't match words with a script.** The script put problems no
  candidate named on the Databricks list and missed the grid commute question, which seven
  reports describe.
- **Filler can quietly make a list too easy.** A bulk rebuild once cut Databricks from 8 hard
  problems to 2. Match the difficulty the reports describe, and otherwise keep the old share of
  hard problems.
- **Old problems can put a wrong topic on the page.** The company page names the three topics with
  the most problems, counting filler. Airbnb's page said "backtracking" because of six old problems
  no report supported. After `just export`, read the page's first sentence. With 8 or more
  reported problems, swap out filler until it names only topics the reports mention.
- **Start with PracHub's page index, it's free.** `https://prachub.com/sitemap-experiences.xml`
  lists every write-up, with the company and role in the URL. Pick this company's software
  pages from it before spending searches.
- **Search snippets are not reports.** Firecrawl finds Reddit threads but can't open them.
  Count a thread only after reading its text through another skill.
- **`agent-reach` can fail with a certificate error on this machine.** Run it with
  `SSL_CERT_FILE=/etc/ssl/certs/ca-bundle.crt`. After a failure it pauses for a minute or more.
- **Never read browser cookies or install add-ons for a search** without asking the user.
- **PracHub's `/interview-guide/` pages look like reports.** Skydio's guide listed
  seven rounds, all marked "unconfirmed", and cited only PracHub's own practice pages.
  Use `/interview-experiences/` pages.
- **The same interview gets posted twice.** Two Anthropic pages describe one loop with the
  same rounds and the same extra LRU cache round. Count it once.
- **A guess must be labelled as one.** If you pick topics from what the company builds,
  say so in a comment at the top of the playlist and leave `reports` out.
- **An entry must open on the site.** Its URL has to match a problem in `curriculum/`
  or `bank/`. Add a missing problem to `bank/` or use a close match, and say which.
- **`tools/playlists/rebuild.py` drops the comments on entries and ignores `bank/`.** Edit the
  entries by hand when the reports name specific problems.
- **Never rename the slug.** Saved goals are keyed by it. The number prefix can change.
