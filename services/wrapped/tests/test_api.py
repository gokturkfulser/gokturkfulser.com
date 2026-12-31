import httpx
import pytest
from fastapi.testclient import TestClient

from app import db
from app.main import app, limiter
from app.models import Snapshot
from app.worker import Worker
from tests.helpers import (
    SYNTH_ZIP,
    lb_client,
    letterboxd_handler,
    make_zip,
    settings,
    tmdb_client,
    tmdb_search_handler,
)


@pytest.fixture
def client(tmp_path):
    limiter._hits.clear()
    with TestClient(app) as c:
        app.state.worker = Worker(
            settings(),
            client_factory=lambda gate: lb_client(letterboxd_handler([]), gate),
            tmdb_factory=lambda: tmdb_client(tmdb_search_handler(), key="k"),
        )
        yield c
    limiter._hits.clear()


def test_scrape_flow_and_year_json(client):
    r = client.post("/imports/scrape", json={"username": "Ornek", "year": 2026})
    assert r.status_code == 202
    body = r.json()
    assert body["status"] == "pending" and body["progress"] == 0
    # çift tıklama aynı işi döndürür
    assert (
        client.post("/imports/scrape", json={"username": "ornek", "year": 2026}).json()["id"]
        == body["id"]
    )

    app.state.worker.run_once()
    done = client.get(f"/imports/{body['id']}").json()
    assert done["status"] == "done" and done["progress"] == 100

    y = client.get("/profiles/ornek/years/2026").json()
    assert y["sources"] == {"diary": "scrape", "watchlist": None}
    assert y["watchlist_available"] is False and y["watchlist"] == []
    assert y["counts"]["watchlist"] == 0
    assert y["counts"]["diary_entries"] == 6
    assert y["counts"]["liked_entries"] is None
    assert y["counts"]["tmdb_unmatched_films"] == 0
    assert y["counts"]["total_runtime_minutes"] == 600
    assert y["counts"]["rating_distribution"]["unrated"] >= 1
    first = y["diary"][0]["film"]
    assert first["runtime"] == 100 and first["directors"] == ["Yon"]
    assert first["tmdb_enriched"] is True
    assert first["tmdb_match"] == "search" and first["tmdb_match_confidence"] == 0.95
    assert client.get("/profiles/ornek/years/1999").status_code == 404


def upload_zip(client, files=SYNTH_ZIP):
    r = client.post("/imports/zip", files={"file": ("x.zip", make_zip(files))})
    assert r.status_code == 202
    app.state.worker.run_once()
    return r.json()


def test_zip_upload_validation(client):
    assert client.post("/imports/zip", files={"file": ("x.zip", b"hello")}).status_code == 400
    big = b"PK" + b"0" * (20 * 1024 * 1024 + 1)
    assert client.post("/imports/zip", files={"file": ("x.zip", big)}).status_code == 413


def test_zip_returns_snapshot_and_owner_token_and_year_json(client):
    body = upload_zip(client)
    assert len(body["snapshot_id"]) >= 32 and len(body["owner_token"]) >= 43  # >= 24 / 32 bayt
    assert client.get(f"/imports/{body['id']}").json()["status"] == "done"
    assert "owner_token" not in client.get(f"/imports/{body['id']}").json()
    y = client.get(f"/snapshots/{body['snapshot_id']}/years/2026").json()
    assert y["username"] == "ornek" and y["sources"]["diary"] == "zip"
    assert y["counts"]["liked_entries"] == 1 and y["counts"]["reviews"] == 1
    # token DB'de düz saklanmaz
    with db.session_scope() as s:
        snap = s.get(Snapshot, body["snapshot_id"])
        assert snap.owner_token_hash != body["owner_token"] and len(snap.owner_token_hash) == 64


def test_snapshot_ids_and_tokens_are_unique_and_long(client):
    ids = {upload_zip(client)["snapshot_id"] for _ in range(3)}
    assert len(ids) == 3 and all(len(i) >= 32 for i in ids)


def test_zip_with_someone_elses_username_does_not_affect_scrape(client):
    client.post("/imports/scrape", json={"username": "ornek", "year": 2026})
    app.state.worker.run_once()
    before = client.get("/profiles/ornek/years/2026").json()
    upload_zip(client)  # profile.csv de "Ornek" diyor
    after = client.get("/profiles/ornek/years/2026").json()
    assert before == after
    assert after["sources"]["diary"] == "scrape"


def test_delete_snapshot_requires_correct_token(client):
    body = upload_zip(client)
    url = f"/snapshots/{body['snapshot_id']}"
    assert client.delete(url).status_code == 401
    assert client.delete(url, headers={"Authorization": "Basic abc"}).status_code == 401
    assert client.delete(url, headers={"Authorization": "Bearer "}).status_code == 401
    assert client.delete(url, headers={"Authorization": "Bearer yanlis"}).status_code == 403
    assert client.get(f"{url}/years/2026").status_code == 200  # hâlâ duruyor
    ok = client.delete(url, headers={"Authorization": f"Bearer {body['owner_token']}"})
    assert ok.status_code == 204
    assert client.get(f"{url}/years/2026").status_code == 404
    assert (
        client.delete(url, headers={"Authorization": f"Bearer {body['owner_token']}"}).status_code
        == 404
    )
    with db.session_scope() as s:
        from sqlalchemy import func, select

        from app.models import DiaryEntry, LikeItem, RatingItem, WatchlistItem

        for model in (DiaryEntry, WatchlistItem, RatingItem, LikeItem):
            n = s.scalar(
                select(func.count())
                .select_from(model)
                .where(model.snapshot_id == body["snapshot_id"])
            )
            assert n == 0


def test_token_of_one_snapshot_cannot_delete_another(client):
    a, b = upload_zip(client), upload_zip(client)
    r = client.delete(
        f"/snapshots/{b['snapshot_id']}", headers={"Authorization": f"Bearer {a['owner_token']}"}
    )
    assert r.status_code == 403
    assert client.get(f"/snapshots/{b['snapshot_id']}/years/2026").status_code == 200


def test_profile_delete_endpoint_is_gone(client):
    client.post("/imports/scrape", json={"username": "ornek", "year": 2026})
    app.state.worker.run_once()
    assert client.delete("/profiles/ornek").status_code in (404, 405)
    assert client.get("/profiles/ornek/years/2026").status_code == 200


def test_rate_limit(client):
    codes = [
        client.post("/imports/scrape", json={"username": f"user{i}", "year": 2026}).status_code
        for i in range(12)
    ]
    assert codes[:10] == [202] * 10 and codes[10:] == [429, 429]


def test_validation_and_unknown_import(client):
    assert client.post("/imports/scrape", json={"username": "a b", "year": 2026}).status_code == 422
    assert client.get("/imports/yok").status_code == 404


def test_cors_only_lab_origin(client):
    ok = client.get("/health", headers={"Origin": "https://finalcut.gokturkfulser.com"})
    assert ok.headers["access-control-allow-origin"] == "https://finalcut.gokturkfulser.com"
    bad = client.get("/health", headers={"Origin": "https://evil.example"})
    assert "access-control-allow-origin" not in bad.headers


def test_cors_preflight_allows_authorization_for_delete(client):
    """Tarayıcı DELETE + Authorization için ön uç isteği (preflight) atar; izin verilmeli."""
    r = client.options(
        "/snapshots/x",
        headers={
            "Origin": "https://finalcut.gokturkfulser.com",
            "Access-Control-Request-Method": "DELETE",
            "Access-Control-Request-Headers": "authorization",
        },
    )
    assert r.status_code == 200
    assert "DELETE" in r.headers["access-control-allow-methods"]
    assert "authorization" in r.headers["access-control-allow-headers"].lower()


def test_error_responses_are_machine_codes_not_text(client):
    assert client.get("/imports/yok").json() == {"detail": {"code": "import_not_found"}}
    assert client.get("/profiles/yokboyleadam/years/2026").json()["detail"] == {
        "code": "profile_not_found"
    }
    assert client.get("/snapshots/yok/years/2026").json()["detail"] == {
        "code": "snapshot_not_found"
    }
    body = upload_zip(client)
    url = f"/snapshots/{body['snapshot_id']}"
    assert client.get(f"{url}/years/1999").json()["detail"] == {"code": "year_no_data"}
    assert client.delete(url).json()["detail"] == {"code": "owner_token_required"}
    assert client.delete(url, headers={"Authorization": "Bearer x"}).json()["detail"] == {
        "code": "owner_token_invalid"
    }
    bad = client.post("/imports/zip", files={"file": ("x.zip", b"not a zip")})
    assert bad.status_code == 400 and bad.json()["detail"] == {"code": "zip_invalid"}
    limited = [client.get("/imports/x") for _ in range(1)]  # limiter yalnızca POST uçlarında
    assert limited[0].status_code == 404


def test_rate_limit_response_is_a_code(client):
    last = None
    for i in range(11):
        last = client.post("/imports/scrape", json={"username": f"user{i}", "year": 2026})
    assert last.status_code == 429 and last.json()["detail"] == {"code": "rate_limited"}
    assert "retry-after" in last.headers


def test_import_status_has_stage_code_and_no_text_fields(client):
    r = client.post("/imports/scrape", json={"username": "kodtest", "year": 2026}).json()
    assert r["stage_code"] == "queued" and "stage" not in r and "error_message" not in r
    while app.state.worker.run_once():
        pass
    done = client.get(f"/imports/{r['id']}").json()
    assert done["stage_code"] == "done" and done["error_code"] is None


def test_failed_import_reports_error_code_only(client):
    app.state.worker = Worker(
        settings(),
        client_factory=lambda gate: lb_client(lambda req: httpx.Response(404, text="yok"), gate),
        tmdb_factory=lambda: tmdb_client(key=""),
    )
    r = client.post("/imports/scrape", json={"username": "yokkisi", "year": 2026}).json()
    while app.state.worker.run_once():
        pass
    j = client.get(f"/imports/{r['id']}").json()
    assert j["status"] == "failed" and j["error_code"] == "profile_not_found"
    assert j["stage_code"] == "failed" and "error_message" not in j


def test_stats_endpoints_numbers_only_and_cached_per_import(client):
    r = client.post("/imports/scrape", json={"username": "statsuser", "year": 2026}).json()
    while app.state.worker.run_once():
        pass
    s = client.get("/profiles/statsuser/years/2026/stats")
    assert s.status_code == 200
    body = s.json()
    assert body["year"] == 2026 and body["entries"] == 6 and body["heatmap"]["counted"] == 6
    assert body["toplam_sure"]["minutes"] == 600
    from app.main import _stats_cache

    import_id, cached = _stats_cache[("u", "statsuser", 2026)]
    assert import_id == r["id"]
    assert client.get("/profiles/statsuser/years/2026/stats").json() == body
    assert _stats_cache[("u", "statsuser", 2026)][1] is cached  # aynı nesne: yeniden hesaplanmadı
    # yeni import gelince eski sonuç geçersiz olur
    with db.session_scope() as sess:
        from sqlalchemy import update

        from app.models import Import
        from app.models import utcnow as now

        sess.execute(
            update(Import).where(Import.id == r["id"]).values(finished_at=now().replace(year=2020))
        )
    r2 = client.post("/imports/scrape", json={"username": "statsuser", "year": 2026}).json()
    assert r2["id"] != r["id"]
    while app.state.worker.run_once():
        pass
    client.get("/profiles/statsuser/years/2026/stats")
    assert _stats_cache[("u", "statsuser", 2026)][0] == r2["id"]


def test_snapshot_stats_endpoint_and_cache_dropped_on_delete(client):
    body = upload_zip(client)
    url = f"/snapshots/{body['snapshot_id']}"
    s = client.get(f"{url}/years/2026/stats")
    assert s.status_code == 200 and s.json()["entries"] == 2
    from app.main import _stats_cache

    assert ("z", body["snapshot_id"], 2026) in _stats_cache
    client.delete(url, headers={"Authorization": f"Bearer {body['owner_token']}"})
    assert ("z", body["snapshot_id"], 2026) not in _stats_cache
    assert client.get(f"{url}/years/2026/stats").status_code == 404


def test_stats_404_codes(client):
    assert client.get("/profiles/yokyok/years/2026/stats").json()["detail"] == {
        "code": "profile_not_found"
    }


def test_zip_kuyrugu_dolunca_503_busy(client, monkeypatch):
    from app import main

    monkeypatch.setattr(main.settings, "zip_queue_max", 2)
    z = make_zip(SYNTH_ZIP)
    for _ in range(2):  # worker kapalı: payload'lar bellekte bekler
        assert client.post("/imports/zip", files={"file": ("x.zip", z)}).status_code == 202
    r = client.post("/imports/zip", files={"file": ("x.zip", z)})
    assert r.status_code == 503
    assert r.json()["detail"]["code"] == "busy" and r.headers["retry-after"]
    app.state.worker._payloads.clear()
    assert client.post("/imports/zip", files={"file": ("x.zip", z)}).status_code == 202
    app.state.worker._payloads.clear()
    while app.state.worker.run_once():  # artakalan bekleyen işleri boşalt (ortak DB)
        pass


def test_health_async_ve_ready_db(client):
    import inspect

    from app import main

    assert inspect.iscoroutinefunction(main.health)  # iş parçacığı havuzunu beklemez
    assert client.get("/health").json()["status"] == "ok"
    assert client.get("/ready").json() == {"status": "ready"}


def test_stats_summary_kapali_ve_tokenli(client, monkeypatch):
    from app import main

    assert client.get("/stats/summary").status_code == 404  # token yok: uç kapalı
    monkeypatch.setattr(main.settings, "stats_token", "sir")
    assert client.get("/stats/summary").status_code == 401
    assert client.get("/stats/summary", headers={"Authorization": "Bearer x"}).status_code == 401
    h = {"Authorization": "Bearer sir"}
    once = client.get("/stats/summary", headers=h).json()
    upload_zip(client)
    j = client.get("/stats/summary", headers=h).json()
    assert j["total"]["ok"] == once["total"]["ok"] + 1
    assert j["today"]["ok"] == once["today"]["ok"] + 1
    assert j["total"]["films"] > once["total"]["films"]
    assert "username" not in str(j)


def test_config_usage_esigi_asinca_gorunur(client, monkeypatch):
    from app import main

    upload_zip(client)
    monkeypatch.setattr(main.settings, "stats_token", "sir")
    toplam = client.get("/stats/summary", headers={"Authorization": "Bearer sir"}).json()["total"]
    monkeypatch.setattr(main.settings, "usage_min_imports", toplam["ok"])
    assert client.get("/config").json()["usage"] is None  # eşikte: henüz aşılmadı
    monkeypatch.setattr(main.settings, "usage_min_imports", toplam["ok"] - 1)
    once = client.get("/config").json()["usage"]
    assert once["stories"] == toplam["ok"] and once["year"] == main.settings.usage_year


def test_kullanim_filmleri_yalniz_o_yil_ve_silinince_dusmez(client, monkeypatch):
    from sqlalchemy import delete, func, select

    from app import db, main
    from app.models import DiaryEntry, ServiceState
    from app.summary import init_year_films

    upload_zip(client)
    with db.session_scope() as s:
        yil = s.scalar(select(func.max(DiaryEntry.watched_date))).year
        kayit = {
            y: s.scalar(
                select(func.count())
                .select_from(DiaryEntry)
                .where(func.strftime("%Y", DiaryEntry.watched_date) == str(y))
            )
            for y in (yil, 1901)
        }
        s.execute(delete(ServiceState).where(ServiceState.key.like("films_watched_%")))
        assert int(init_year_films(s, yil).value) == kayit[yil] > 0
        assert int(init_year_films(s, 1901).value) == kayit[1901] == 0
    monkeypatch.setattr(main.settings, "usage_min_imports", 0)
    monkeypatch.setattr(main.settings, "usage_year", yil)
    once = client.get("/config").json()["usage"]["films"]
    r = upload_zip(client)
    sonra = client.get("/config").json()["usage"]["films"]
    assert sonra > once
    j = r if isinstance(r, dict) else r.json()
    client.delete(
        f"/snapshots/{j['snapshot_id']}", headers={"Authorization": f"Bearer {j['owner_token']}"}
    )
    assert client.get("/config").json()["usage"]["films"] == sonra


def test_gorsel_yollari_acao_yildiz_ve_vary_origin_yok(client):
    r = client.get("/og/default.png", headers={"Origin": "https://finalcut.gokturkfulser.com"})
    assert r.status_code == 200
    assert r.headers["access-control-allow-origin"] == "*"
    assert "origin" not in r.headers.get("vary", "").lower()
    assert "public" in r.headers["cache-control"] and "set-cookie" not in r.headers
    r2 = client.get(
        "/og/default.png"
    )  # Origin'siz de aynı başlık: önbellekteki kopya her yerde geçerli
    assert r2.headers["access-control-allow-origin"] == "*"
