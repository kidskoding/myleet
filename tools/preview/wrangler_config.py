"""Writes the Worker config a PR preview deploys with. Each PR gets its own Worker,
`myleet-pr-<n>`, served at `https://pr-<n>.myleet.dev`, built from production's wrangler.jsonc
with production's domain, workers.dev address and cron jobs taken out. Production never reads
this file; wrangler.jsonc stays as it is.

With a preview database id, the preview binds that database, uses its own address as
SITE_ORIGIN and turns on the demo learner sign-in. Without one it keeps production's database
and SITE_ORIGIN, so the API refuses its changes and it runs as a guest.

Usage: python tools/preview/wrangler_config.py <wrangler.jsonc> <pr number> <out.json> [preview database id]
Prints the preview's address.
"""

import json
import sys
from pathlib import Path
from typing import Any

DATABASE_NAME = "myleet-preview"


def strip_comments(text: str) -> str:
    """JSONC to JSON: drops `//` and `/* */` comments outside strings."""
    out: list[str] = []
    i, n, in_string = 0, len(text), False
    while i < n:
        c = text[i]
        if in_string:
            out.append(c)
            if c == "\\" and i + 1 < n:
                out.append(text[i + 1])
                i += 1
            elif c == '"':
                in_string = False
        elif c == '"':
            in_string = True
            out.append(c)
        elif text.startswith("//", i):
            while i < n and text[i] != "\n":
                i += 1
            continue
        elif text.startswith("/*", i):
            end = text.find("*/", i + 2)
            i = n if end < 0 else end + 2
            continue
        else:
            out.append(c)
        i += 1
    return "".join(out)


def worker_name(config: dict[str, Any], pr: int) -> str:
    return f"{config['name']}-pr-{pr}"


def preview_host(config: dict[str, Any], pr: int) -> str:
    """`pr-<n>.myleet.dev`: one level under production's domain, so the zone's certificate covers it."""
    site = config["vars"]["SITE_ORIGIN"]
    if not site.startswith("https://"):
        raise SystemExit(f"SITE_ORIGIN should be https, got {site}")
    return f"pr-{pr}.{site.removeprefix('https://')}"


def preview_config(config: dict[str, Any], pr: int, database_id: str | None) -> dict[str, Any]:
    if pr < 1:
        raise SystemExit(f"not a PR number: {pr}")
    host = preview_host(config, pr)
    out = json.loads(json.dumps(config))
    out["name"] = worker_name(config, pr)
    out["routes"] = [{"pattern": host, "custom_domain": True}]
    out["workers_dev"] = False
    out["preview_urls"] = False
    # Reminders and LeetCode sync belong to production alone.
    out["triggers"] = {"crons": []}
    if database_id:
        (db,) = out["d1_databases"]
        if database_id == db["database_id"]:
            raise SystemExit("the preview database must not be production's")
        db["database_name"] = DATABASE_NAME
        db["database_id"] = database_id
        out["vars"] |= {
            "SITE_ORIGIN": f"https://{host}",
            "PREVIEW_DEMO": "on",
            # Their redirect addresses and the sign-in emails point at production, so the
            # preview offers only the demo sign-ins.
            "GITHUB_CLIENT_ID": "",
            "GOOGLE_CLIENT_ID": "",
            "EMAIL_FROM": "",
        }
    return out


def main() -> None:
    source, pr, dest = sys.argv[1], int(sys.argv[2]), sys.argv[3]
    database_id = sys.argv[4] if len(sys.argv) > 4 else None
    config = json.loads(strip_comments(Path(source).read_text()))
    out = preview_config(config, pr, database_id)
    Path(dest).write_text(json.dumps(out, indent=2) + "\n")
    print(f"https://{preview_host(config, pr)}")


if __name__ == "__main__":
    main()
