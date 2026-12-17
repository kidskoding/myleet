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
    assert config["name"] == "myleet"
    assert config["vars"]["SITE_ORIGIN"] == "https://myleet.dev"
    assert "PREVIEW_DEMO" not in config["vars"]


def test_comments_inside_strings_survive():
    assert json.loads(strip_comments('{"a": "https://x//y", /* c */ "b": 1 // d\n}')) == {"a": "https://x//y", "b": 1}


@pytest.mark.parametrize("database_id", ["preview-db-id", None])
def test_preview_is_its_own_worker_on_its_own_subdomain(database_id):
    config = production()
    out = preview_config(config, 68, database_id)
    assert out["name"] == "myleet-pr-68"
    assert out["routes"] == [{"pattern": "pr-68.myleet.dev", "custom_domain": True}]
    assert out["workers_dev"] is False
    assert out["preview_urls"] is False
    assert out["triggers"] == {"crons": []}
    assert config["name"] == "myleet"
    assert config["routes"] == [{"pattern": "myleet.dev", "custom_domain": True}]
    assert config["triggers"]["crons"]


def test_preview_points_at_its_own_database_and_address():
    config = production()
    out = preview_config(config, 68, "preview-db-id")
    assert out["d1_databases"][0]["database_id"] == "preview-db-id"
    assert out["d1_databases"][0]["database_name"] == "myleet-preview"
    assert out["d1_databases"][0]["binding"] == "DB"
    assert out["vars"]["SITE_ORIGIN"] == "https://pr-68.myleet.dev"
    assert out["vars"]["PREVIEW_DEMO"] == "on"
    assert out["vars"]["GOOGLE_CLIENT_ID"] == out["vars"]["GITHUB_CLIENT_ID"] == out["vars"]["EMAIL_FROM"] == ""
    assert config["vars"]["SITE_ORIGIN"] == "https://myleet.dev"


def test_without_its_database_the_preview_stays_a_guest():
    config = production()
    out = preview_config(config, 68, None)
    assert out["d1_databases"] == config["d1_databases"]
    assert out["vars"] == config["vars"]


def test_refuses_production_database():
    config = production()
    with pytest.raises(SystemExit):
        preview_config(config, 68, config["d1_databases"][0]["database_id"])


@pytest.mark.parametrize("pr", [0, -1])
def test_refuses_a_bad_pr_number(pr):
    with pytest.raises(SystemExit):
        preview_config(production(), pr, None)
