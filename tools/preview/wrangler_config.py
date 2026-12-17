"""Writes the Worker config a PR preview uploads with: production's wrangler.jsonc pointed at
the separate preview database, with the demo learner sign-in turned on and the real sign-in
providers turned off. Production never reads this file; wrangler.jsonc stays as it is.

Usage: python tools/preview/wrangler_config.py <wrangler.jsonc> <pr number> <preview database id> <out.json>
Prints the preview's address, which the config also uses as its SITE_ORIGIN.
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


def preview_origin(config: dict[str, Any], pr: int) -> str:
    """`https://pr-<n>-myleet.<account>.workers.dev`, the alias `wrangler versions upload` gives."""
    legacy = config["vars"]["LEGACY_ORIGIN"]
    account = legacy.removeprefix(f"https://{config['name']}.").removesuffix(".workers.dev")
    return f"https://pr-{pr}-{config['name']}.{account}.workers.dev"


def preview_config(config: dict[str, Any], pr: int, database_id: str) -> dict[str, Any]:
    out = json.loads(json.dumps(config))
    (db,) = out["d1_databases"]
    if database_id == db["database_id"]:
        raise SystemExit("the preview database must not be production's")
    db["database_name"] = DATABASE_NAME
    db["database_id"] = database_id
    out["vars"] |= {
        "SITE_ORIGIN": preview_origin(config, pr),
        "PREVIEW_DEMO": "on",
        # Their redirect addresses and the sign-in emails point at production, so the preview
        # offers only the demo sign-ins.
        "GITHUB_CLIENT_ID": "",
        "GOOGLE_CLIENT_ID": "",
        "EMAIL_FROM": "",
    }
    return out


def main() -> None:
    source, pr, database_id, dest = sys.argv[1], int(sys.argv[2]), sys.argv[3], sys.argv[4]
    config = json.loads(strip_comments(Path(source).read_text()))
    out = preview_config(config, pr, database_id)
    Path(dest).write_text(json.dumps(out, indent=2) + "\n")
    print(out["vars"]["SITE_ORIGIN"])


if __name__ == "__main__":
    main()
