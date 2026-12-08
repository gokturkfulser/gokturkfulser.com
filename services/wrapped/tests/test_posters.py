"""Poster cache, renk çıkarımı, /posters ucu ve poster_colors aşaması (gerçek ağ yok)."""

import io
import os
import time

import httpx
import pytest
from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import select, text

from app import db
from app.importer import poster_colors
from app.main import app
from app.models import Film
from app.posters import PosterStore, renk_cikar


def jpeg(color=(200, 30, 30), border=(0, 0, 0), size=(40, 60), inner=None) -> bytes:
    im = Image.new("RGB", size, border)
    inner = inner or (4, 4, size[0] - 4, size[1] - 4)
    im.paste(Image.new("RGB", (inner[2] - inner[0], inner[3] - inner[1]), color), inner[:2])
    buf = io.BytesIO()
    im.save(buf, "JPEG", quality=95)
    return buf.getvalue()


def cdn(calls: list[str], body: bytes | None = None, status: int = 200):
    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(str(request.url))
        return httpx.Response(status, content=body if body is not None else jpeg())

    return httpx.MockTransport(handler)


def store(tmp_path, calls, **kw) -> PosterStore:
    return PosterStore(
        str(tmp_path / "p"),
        "https://img.test/t/p",
        transport=cdn(calls, **{k: kw.pop(k) for k in ("body", "status") if k in kw}),
        **kw,
    )


# --- renk ---
def test_dominant_ignores_dark_border_and_is_red():
    r = renk_cikar(jpeg((200, 30, 30)))
    assert not r.gray
    assert r.dominant.startswith("#") and len(r.dominant) == 7
    red = int(r.dominant[1:3], 16)
    assert red > 150 and r.hue < 15 or r.hue > 345
    assert r.saturation > 0.5 and 1 <= len(r.palette) <= 3


def test_palette_has_distinct_colors():
    im = Image.new("RGB", (40, 60), (200, 30, 30))
    im.paste(Image.new("RGB", (40, 25), (30, 60, 200)), (0, 35))
    buf = io.BytesIO()
    im.save(buf, "JPEG", quality=95)
    r = renk_cikar(buf.getvalue())
    assert len(r.palette) >= 2 and len(set(r.palette)) == len(r.palette)


def test_grey_poster_is_flagged_gray():
    r = renk_cikar(jpeg((128, 128, 128), border=(20, 20, 20)))
    assert r.gray and r.saturation < 0.1


def test_invalid_image_raises():
    with pytest.raises(ValueError, match="poster"):
        renk_cikar(b"not an image")


# --- cache ---
def test_store_downloads_once_then_serves_from_disk(tmp_path):
    calls: list[str] = []
    s = store(tmp_path, calls)
    p1 = s.al("w185", 550, "/abc123.jpg")
    p2 = s.al("w185", 550, "/abc123.jpg")
    assert p1 == p2 and p1.exists() and len(calls) == 1
    assert calls[0] == "https://img.test/t/p/w185/abc123.jpg"
    assert s.boyut_toplami()[0] == 1


def test_store_redownloads_after_six_month_rule(tmp_path):
    calls: list[str] = []
    s = store(tmp_path, calls, max_age_days=150)
    p = s.al("w92", 1, "/abc123.jpg")
    old = time.time() - 151 * 86400
    os.utime(p, (old, old))
    s.al("w92", 1, "/abc123.jpg")
    assert len(calls) == 2


def test_store_rejects_bad_responses(tmp_path):
    calls: list[str] = []
    assert store(tmp_path, calls, status=404).al("w92", 1, "/abc123.jpg") is None
    assert store(tmp_path, calls, body=b"<html>").al("w92", 2, "/abc123.jpg") is None
    with pytest.raises(ValueError, match="w500"):
        store(tmp_path, calls).al("w500", 3, "/abc123.jpg")


# --- uç ---
@pytest.fixture
def client(tmp_path):
    with TestClient(app) as c:
        calls: list[str] = []
        app.state.posters = store(tmp_path, calls)
        c.calls = calls
        with db.session_scope() as s:
            s.add(
                Film(
                    letterboxd_slug="pf",
                    title="PF",
                    tmdb_id=424242,
                    tmdb_type="movie",
                    tmdb_json={"poster_path": "/abc123.jpg"},
                )
            )
            s.add(
                Film(
                    letterboxd_slug="nop",
                    title="NoPoster",
                    tmdb_id=424243,
                    tmdb_type="movie",
                    tmdb_json={"poster_path": None},
                )
            )
        yield c
        with db.session_scope() as s:
            for f in s.scalars(select(Film).where(Film.letterboxd_slug.in_(["pf", "nop"]))):
                s.delete(f)


def test_poster_endpoint_serves_with_cache_headers_etag_and_cors(client):
    r = client.get(
        "/posters/424242/w92.jpg", headers={"Origin": "https://finalcut.gokturkfulser.com"}
    )
    assert r.status_code == 200 and r.headers["content-type"] == "image/jpeg"
    assert "max-age" in r.headers["cache-control"]
    assert r.headers["access-control-allow-origin"] == "https://finalcut.gokturkfulser.com"
    etag = r.headers["etag"]
    r2 = client.get("/posters/424242/w92.jpg", headers={"If-None-Match": etag})
    assert r2.status_code == 304 and len(client.calls) == 1


def test_poster_endpoint_is_not_an_open_proxy(client):
    assert client.get("/posters/999/w92.jpg").status_code == 404  # DB'de yok
    assert client.get("/posters/424243/w92.jpg").status_code == 404  # poster_path yok
    assert client.get("/posters/424242/w500.jpg").status_code == 404  # boyut yok
    assert client.calls == []


# --- aşama ---
def test_poster_colors_stage_writes_once_per_film(tmp_path, database):
    with db.session_scope() as s:
        s.add(
            Film(
                letterboxd_slug="a", title="A", tmdb_id=1, tmdb_json={"poster_path": "/a1b2c3.jpg"}
            )
        )
        s.add(Film(letterboxd_slug="b", title="B", tmdb_id=2, tmdb_json={"poster_path": None}))
        s.add(Film(letterboxd_slug="c", title="C", tmdb_id=None))
    calls: list[str] = []
    st = store(tmp_path, calls)
    prog: list[str] = []
    n = poster_colors(st, ["a", "b", "c"], lambda pct, code, *a: prog.append(code), 95, 99)
    assert n == 1 and len(calls) == 1 and prog == ["poster_colors"]
    with db.session_scope() as s:
        a = s.get(Film, "a")
        assert a.poster_dominant and len(a.poster_palette) >= 1 and a.poster_gray is False
        assert s.get(Film, "b").poster_dominant is None
    assert poster_colors(st, ["a"], lambda *a: None, 95, 99) == 0 and len(calls) == 1


def test_missing_columns_are_added_idempotently(tmp_path):
    from sqlalchemy import create_engine

    path = tmp_path / "old"
    path.mkdir()
    eng = create_engine(f"sqlite:///{(path / 'app.db').as_posix()}")
    with eng.begin() as c:
        c.execute(
            text(
                "CREATE TABLE films (letterboxd_slug VARCHAR(200) PRIMARY KEY, title VARCHAR(300))"
            )
        )
    eng.dispose()
    db.init_db(str(path))
    db.dispose()
    db.init_db(str(path))  # ikinci kez: hata yok
    with db.session_scope() as s:
        cols = {r[1] for r in s.execute(text("PRAGMA table_info(films)"))}
    db.dispose()
    assert {"poster_dominant", "poster_colors_at", "tmdb_json"} <= cols


# --- TMDB 6 ay kuralı: yenileme / silme / poster temizliği ---
def _eski(gun: int):
    from app.models import utcnow

    return utcnow() - __import__("datetime").timedelta(days=gun)


def _tmdb_fake(handler):
    from tests.helpers import tmdb_client

    return tmdb_client(handler)


def _film(slug, gun, poster="/old123.jpg", tid=7):
    return Film(
        letterboxd_slug=slug, title=slug, tmdb_id=tid, tmdb_type="movie",
        tmdb_json={"poster_path": poster, "runtime": 100}, tmdb_fetched_at=_eski(gun),
        poster_dominant="#aa0000", poster_palette=["#aa0000"], poster_hue=0.0,
        poster_lightness=0.3, poster_saturation=0.8, poster_gray=False,
        poster_colors_at=_eski(gun), tmdb_candidate_id=5, tmdb_candidate_title="X",
    )  # fmt: skip


def _run(tmdb, **kw):
    from app.importer import refresh_stale_tmdb

    return refresh_stale_tmdb(tmdb, refresh_days=150, delete_days=180, limit=50, **kw)


def test_refresh_updates_stale_and_resets_colors_when_poster_changes(database):
    with db.session_scope() as s:
        s.add_all([_film("fresh", 10, tid=1), _film("stale", 160, tid=2)])
    calls: list[str] = []

    def handler(req: httpx.Request) -> httpx.Response:
        calls.append(req.url.path)
        return httpx.Response(200, json={"id": 2, "poster_path": "/new456.jpg", "runtime": 99})

    out = _run(_tmdb_fake(handler))
    assert out == {"refreshed": 1, "deleted": 0, "failed": 0} and len(calls) == 1
    with db.session_scope() as s:
        st, fr = s.get(Film, "stale"), s.get(Film, "fresh")
        assert st.tmdb_json["poster_path"] == "/new456.jpg" and st.tmdb_fetched_at > _eski(1)
        assert st.poster_dominant is None and st.poster_colors_at is None  # yeniden çıkarılsın
        assert fr.poster_dominant == "#aa0000"


def test_failed_refresh_keeps_until_180_then_deletes_tmdb_fields(database):
    with db.session_scope() as s:
        s.add_all([_film("young", 160, tid=1), _film("old", 200, tid=2), _film("gone", 170, tid=3)])
    out = _run(_tmdb_fake(lambda req: httpx.Response(404, json={})))  # 404 dahil
    assert (out["refreshed"], out["failed"], out["deleted"]) == (0, 3, 1)
    with db.session_scope() as s:
        young, old = s.get(Film, "young"), s.get(Film, "old")
        assert young.tmdb_json is not None and young.poster_dominant == "#aa0000"
        assert old is not None  # film kaydı kalır
        assert old.tmdb_json is None and old.tmdb_fetched_at is None
        assert old.poster_dominant is None and old.tmdb_candidate_title is None
        assert old.tmdb_id == 2  # kimlik bizim eşleşmemiz: kalır


def test_expired_data_deleted_even_without_api_key(database):
    from tests.helpers import tmdb_client

    with db.session_scope() as s:
        s.add_all([_film("old", 200, tid=1), _film("mid", 160, tid=2)])
    out = _run(tmdb_client(None, key=""))
    assert (out["refreshed"], out["deleted"]) == (0, 1)
    with db.session_scope() as s:
        assert s.get(Film, "old").tmdb_json is None and s.get(Film, "mid").tmdb_json is not None


def test_refresh_yields_to_pending_imports(database):
    with db.session_scope() as s:
        s.add_all([_film("a", 160, tid=1), _film("b", 161, tid=2)])
    calls: list[str] = []

    def handler(req: httpx.Request) -> httpx.Response:
        calls.append(req.url.path)
        return httpx.Response(200, json={"id": 1, "poster_path": "/old123.jpg"})

    out = _run(_tmdb_fake(handler), should_stop=lambda: len(calls) >= 1)
    assert out["refreshed"] == 1 and len(calls) == 1


def test_poster_purge_removes_only_files_older_than_180_days(tmp_path):
    st = store(tmp_path, [])
    new = st.al("w92", 1, "/abc123.jpg")
    old = st.al("w92", 2, "/abc123.jpg")
    old185 = st.al("w185", 3, "/abc123.jpg")
    t = time.time() - 181 * 86400
    os.utime(old, (t, t))
    os.utime(old185, (t, t))
    assert st.purge(180) == 2 and new.exists() and not old.exists() and not old185.exists()


def test_worker_refresh_runs_daily_and_purges_posters(database, tmp_path):
    from app.worker import Worker
    from tests.helpers import settings

    with db.session_scope() as s:
        s.add(_film("old", 200, tid=1))
    calls: list[str] = []
    ps = store(tmp_path, calls)
    f = ps.al("w92", 9, "/abc123.jpg")
    t = time.time() - 181 * 86400
    os.utime(f, (t, t))
    w = Worker(
        settings(),
        tmdb_factory=lambda: _tmdb_fake(lambda req: httpx.Response(404, json={})),
        poster_factory=lambda: ps,
    )
    out = w.maybe_refresh()
    assert out["deleted"] == 1 and out["posters_purged"] == 1
    assert w.maybe_refresh() is None  # aynı gün ikinci tur yok
