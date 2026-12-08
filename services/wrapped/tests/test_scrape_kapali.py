"""SCRAPE_ENABLED=false: Letterboxd'a hiç gidilmez; ZIP yolu açık kalır (ağ yok)."""

import pytest
from pydantic import ValidationError
from sqlalchemy import func, select

from app.budget import LetterboxdBudget
from app.config import Settings
from app.db import session_scope
from app.main import app, limiter
from app.main import settings as app_settings
from app.models import Import, LetterboxdRequest
from tests.helpers import SYNTH_ZIP, make_zip
from tests.test_api import client  # noqa: F401
from tests.test_budget import worker
from tests.test_import_flow import count, queue, status


@pytest.fixture
def scrape_off(monkeypatch):
    monkeypatch.setattr(app_settings, "scrape_enabled", False)


def test_config_endpoint_reports_flag(client, monkeypatch):  # noqa: F811
    r = client.get("/config")
    assert r.status_code == 200 and r.json() == {"scrape_enabled": True}
    monkeypatch.setattr(app_settings, "scrape_enabled", False)
    assert client.get("/config").json() == {"scrape_enabled": False}


def test_scrape_endpoint_returns_503_without_touching_anything(client, scrape_off):  # noqa: F811
    hits_before = sum(len(v) for v in limiter._hits.values())
    jobs_before, lb_before = count(Import), count(LetterboxdRequest)
    r = client.post("/imports/scrape", json={"username": "ornek", "year": 2026})
    assert r.status_code == 503
    assert r.json()["detail"] == {"code": "scrape_disabled"}
    assert (count(Import), count(LetterboxdRequest)) == (jobs_before, lb_before)
    assert sum(len(v) for v in limiter._hits.values()) == hits_before  # hız sınırı harcanmadı


def test_zip_still_works_when_scrape_is_off(client, scrape_off):  # noqa: F811
    r = client.post("/imports/zip", files={"file": ("x.zip", make_zip(SYNTH_ZIP))})
    assert r.status_code == 202 and r.json()["kind"] == "zip"


def test_worker_fails_pending_scrape_jobs_without_requests(database):
    calls: list = []
    w = worker(calls, scrape_enabled=False)
    job_id = queue("scrape")
    assert w.run_once() is False  # çalıştırılacak iş yok
    assert calls == []  # Letterboxd'a tek istek bile gitmedi
    assert status(job_id)[:2] == ("failed", "scrape_disabled")
    with session_scope() as s:
        assert s.scalar(select(func.count()).select_from(LetterboxdRequest)) == 0


def test_worker_still_runs_zip_jobs_when_scrape_is_off(database):
    calls: list = []
    w = worker(calls, scrape_enabled=False)
    scrape_id = queue("scrape")
    zip_id = queue("zip")
    # ZIP işinin yükü yoksa zip_lost ile biter; önemli olan: sıradaki çalıştırılabilir iş o
    assert w.run_once() is True
    assert status(scrape_id)[:2] == ("failed", "scrape_disabled")
    assert status(zip_id)[0] in ("failed", "done")
    assert calls == []


def test_zero_budget_is_rejected_not_silently_raised_to_one():
    with pytest.raises(ValidationError):
        Settings(letterboxd_hourly_budget=0, data_dir="x")
    with pytest.raises(ValueError, match="scrape_enabled"):
        LetterboxdBudget(0, 30)
    assert app is not None
