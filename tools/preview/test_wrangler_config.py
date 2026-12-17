import json
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).parent))
from wrangler_config import preview_config, strip_comments  # noqa: E402

WRANGLER = Path(__file__).resolve().parents[2] / "worker" / "wrangler.jsonc"


def production() -> dict:
    return json.loads(strip_comments(WRANGLER.read_text()))


def test_reads_the_real_config():
    config = production()
    assert config["vars"]["SITE_ORIGIN"] == "https://myleet.dev"
    assert "PREVIEW_DEMO" not in config["vars"]


def test_comments_inside_strings_survive():
    assert json.loads(strip_comments('{"a": "https://x//y", /* c */ "b": 1 // d\n}')) == {"a": "https://x//y", "b": 1}


def test_preview_points_at_its_own_database_and_address():
    config = production()
    out = preview_config(config, 68, "preview-db-id")
    assert out["d1_databases"][0]["database_id"] == "preview-db-id"
    assert out["d1_databases"][0]["database_name"] == "myleet-preview"
    assert out["d1_databases"][0]["binding"] == "DB"
    assert out["vars"]["SITE_ORIGIN"] == "https://pr-68-myleet.anirudhkonidala.workers.dev"
    assert out["vars"]["PREVIEW_DEMO"] == "on"
    assert out["vars"]["GOOGLE_CLIENT_ID"] == out["vars"]["GITHUB_CLIENT_ID"] == out["vars"]["EMAIL_FROM"] == ""
    assert config["vars"]["SITE_ORIGIN"] == "https://myleet.dev"


def test_refuses_production_database():
    config = production()
    with pytest.raises(SystemExit):
        preview_config(config, 68, config["d1_databases"][0]["database_id"])
