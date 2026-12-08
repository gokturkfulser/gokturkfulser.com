"""Letterboxd istek bütçesi, devre kesici, tazelik ve yıl'sız film (ağ yok)."""

import datetime as dt
import re

import httpx
from fastapi.testclient import TestClient
from sqlalchemy import func, select, update

from app.db import session_scope
from app.main import app, limiter
from app.models import DiaryEntry, Import, LetterboxdRequest, ServiceState, utcnow
from app.worker import Worker
from tests.helpers import (
    SYNTH_ZIP,
    fixture,
    lb_client,
    letterboxd_handler,
    make_zip,
    settings,
    tmdb_client,
    tmdb_search_handler,
)
from tests.test_import_flow import _films, count, queue, status


def worker(calls, *, budget=120, handler=None, tmdb=None, **kw):
    return Worker(
        settings(letterboxd_hourly_budget=budget, **kw),
        client_factory=lambda gate: lb_client(handler or letterboxd_handler(calls, **{}), gate),
        tmdb_factory=lambda: tmdb_client(tmdb, key="k" if tmdb else ""),
    )


def age_requests(minutes: int) -> None:
    with session_scope() as s:
        s.execute(update(LetterboxdRequest).values(at=utcnow() - dt.timedelta(minutes=minutes)))


def test_every_letterboxd_request_is_counted_in_db_and_survives_restart(database):
    calls: list[str] = []
    queue()
    worker(calls).run_once()
    assert count(LetterboxdRequest) == len(calls) == 2
    restarted = worker([])  # yeni süreç: sayaç DB'den gelir
    with session_scope() as s:
        assert restarted.budget.used(s) == 2


def test_budget_exhausted_keeps_scrape_pending_with_queue_info(database):
    calls: list[str] = []
    with session_scope() as s:
        s.add_all([LetterboxdRequest(at=utcnow() - dt.timedelta(minutes=10)) for _ in range(2)])
    w = worker(calls, budget=3)  # tahmin 2 istek, kalan 1 -> bekler
    job = queue()
    assert w.run_once() is False
    assert calls == [] and status(job)[0] == "pending"
    with session_scope() as s:
        info = w.budget.queue_info(s, s.get(Import, job))
    assert info.position == 1 and info.reason == "budget"
    assert 0 < info.wait_seconds <= 3600
    age_requests(61)  # pencere kaydı: yer açıldı
    assert w.run_once() is True
    assert status(job)[0] == "done"


def test_budget_runs_out_mid_job_requeues_without_extra_request(database):
    calls: list[str] = []
    w = worker(calls, budget=1)
    job = queue()
    assert w.run_once() is True
    assert len(calls) == 1  # ikinci sayfa için istek ATILMADI
    assert status(job)[0] == "pending"
    assert count(DiaryEntry) == 0


def test_blocked_trips_breaker_then_no_requests_for_30_minutes(database):
    calls: list[str] = []
    job = queue()
    w = worker(calls, handler=letterboxd_handler(calls, diary_status=403))
    w.run_once()
    assert status(job)[:2] == ("failed", "letterboxd_blocked")
    n = len(calls)
    with session_scope() as s:
        assert w.budget.blocked_until(s) is not None
    # devre kesici açıkken yeni scrape işi hiç istek atmadan bekler
    pending = queue(username="baska")
    ok = worker(calls)
    assert ok.run_once() is False
    assert len(calls) == n and status(pending)[0] == "pending"
    with session_scope() as s:
        info = ok.budget.queue_info(s, s.get(Import, pending))
    assert info.reason == "breaker" and info.blocked_until is not None
    assert 29 * 60 <= info.wait_seconds <= 30 * 60
    # süre dolunca devam
    with session_scope() as s:
        s.execute(
            update(ServiceState).values(value=(utcnow() - dt.timedelta(seconds=1)).isoformat())
        )
    assert ok.run_once() is True
    assert status(pending)[0] == "done"


def test_zip_job_runs_without_letterboxd_while_breaker_open(database):
    calls: list[str] = []
    job = queue()
    worker(calls, handler=letterboxd_handler(calls, diary_status=403)).run_once()
    n = len(calls)
    zjob = queue(kind="zip", username=None, year=None)
    w = worker(calls)
    w.submit_zip(zjob, make_zip(SYNTH_ZIP))
    assert w.run_once() is True
    assert status(zjob)[0] == "done" and len(calls) == n  # boxd.it/film sayfası isteği yok
    assert status(job)[1] == "letterboxd_blocked"
    # çözülemeyen filmler boxd-<kod> anahtarıyla kalır
    assert any(f.letterboxd_slug.startswith("boxd-") for f in _films())


def test_diary_row_without_year_is_unmatched_with_low_score_candidate(database):
    html = re.sub(
        r'<td class="[^"]*col-releaseyear[^"]*".*?</td>',
        "",
        fixture("diary_sayfa1.html"),
        flags=re.S,
    )
    assert "col-releaseyear" not in html

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/page/2/"):
            return httpx.Response(200, text=fixture("diary_son_sayfa.html"))
        return httpx.Response(200, text=html)

    queue()
    worker([], handler=handler, tmdb=tmdb_search_handler()).run_once()
    films = _films()
    no_year = [f for f in films if f.year is None]
    assert no_year
    # yıl yok -> en çok 0.5 (yalnız başlık) < 0.7: yanlış filme bağlanmaz
    assert all(f.tmdb_id is None and f.tmdb_candidate_score == 0.5 for f in no_year)


# --- tazelik (API) ---
def _api_client(tmp_path):
    limiter._hits.clear()
    return TestClient(app)


def test_fresh_scrape_is_reused_and_expired_one_is_not(tmp_path):
    with _api_client(tmp_path) as c:
        calls: list[str] = []
        app.state.worker = worker(calls, tmdb=tmdb_search_handler())
        first = c.post("/imports/scrape", json={"username": "Tazeuser", "year": 2026}).json()
        assert first["reused"] is False
        while app.state.worker.run_once():  # ortak test DB'sinde eski bekleyen işler olabilir
            pass
        n = len(calls)
        again = c.post("/imports/scrape", json={"username": "tazeuser", "year": 2026})
        assert again.status_code == 202
        body = again.json()
        assert body["reused"] is True and body["id"] == first["id"] and body["status"] == "done"
        assert app.state.worker.run_once() is False and len(calls) == n  # yeni iş / istek yok
        with session_scope() as s:
            jobs = s.scalar(
                select(func.count())
                .select_from(Import)
                .where(Import.year == 2026, Import.username == "tazeuser")
            )
        # başka yıl taze sayılmaz
        other = c.post("/imports/scrape", json={"username": "tazeuser", "year": 2025}).json()
        assert other["reused"] is False and other["id"] != first["id"]
        # 13 saat önce bitmiş alım taze değil
        with session_scope() as s:
            s.execute(
                update(Import)
                .where(Import.id == first["id"])
                .values(finished_at=utcnow() - dt.timedelta(hours=13))
            )
        stale = c.post("/imports/scrape", json={"username": "tazeuser", "year": 2026}).json()
        assert stale["reused"] is False and stale["id"] != first["id"] and jobs >= 1
        # bekleyen iş için ImportStatus kuyruk alanlarını taşır
        assert stale["queue_position"] >= 1 and stale["status"] == "pending"
    limiter._hits.clear()
