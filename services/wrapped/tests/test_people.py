"""Kişi verisi: TMDB kırpma, `people` tablosu, kişiler istatistiği, portre ucu, backfill."""

import httpx
import pytest
from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import select

from app import db
from app.importer import backfill_people, kisileri_yaz, people_backfill_ozeti
from app.main import app
from app.models import Film, Person, utcnow
from app.posters import PortreStore
from app.schemas import PersonRef
from app.stats import compute, kisiler
from app.tmdb import trim_movie, trim_tv
from tests.helpers import tmdb_client
from tests.stats_helpers import entry, film, year_data
from tests.test_posters import cdn, jpeg


# --- TMDB kırpma ---
def test_trim_movie_keeps_names_and_adds_people():
    raw = {
        "credits": {
            "crew": [
                {"id": 7, "name": "Dir", "job": "Director", "profile_path": "/d.jpg"},
                {"id": 8, "name": "Writer", "job": "Writer", "profile_path": "/w.jpg"},
            ],
            "cast": [
                {"id": 1, "name": "A", "profile_path": "/a1b2c3.jpg"},
                {"id": 2, "name": "B", "profile_path": None},
                {"id": 1, "name": "A", "profile_path": "/a1b2c3.jpg"},  # yinelenen
            ]
            + [{"id": 100 + i, "name": f"X{i}"} for i in range(12)],
        }
    }
    t = trim_movie(raw)
    assert t["directors"] == ["Dir"] and t["cast"][:2] == ["A", "B"]  # eski alanlar aynen
    assert t["director_people"] == [{"id": 7, "name": "Dir", "profile_path": "/d.jpg"}]
    assert t["cast_people"][0] == {"id": 1, "name": "A", "profile_path": "/a1b2c3.jpg"}
    assert t["cast_people"][1]["profile_path"] is None
    assert len(t["cast_people"]) <= 10 and len({p["id"] for p in t["cast_people"]}) == len(
        t["cast_people"]
    )


def test_trim_tv_creators_are_directors_cast_empty():
    t = trim_tv({"created_by": [{"id": 5, "name": "Cr", "profile_path": "/c.jpg"}]})
    assert t["director_people"] == [{"id": 5, "name": "Cr", "profile_path": "/c.jpg"}]
    assert t["cast_people"] == [] and t["cast"] == []


# --- kisiler ---
def _f(slug, dirs=(), cast=(), **kw):
    return film(
        slug,
        directors=[n for _, n in dirs],
        cast=[n for _, n in cast],
        director_people=[PersonRef(id=i, name=n, has_portrait=i % 2 == 1) for i, n in dirs],
        cast_people=[PersonRef(id=i, name=n, has_portrait=i % 2 == 1) for i, n in cast],
        **kw,
    )


def _es(fs):
    return [entry(f, f"2026-03-{i + 1:02d}") for i, f in enumerate(fs)]


def test_kisiler_groups_by_person_id_not_name():
    # aynı ad, iki farklı kişi: id'ye göre ayrı sayılır
    fs = [
        _f("a", dirs=[(1, "Same Name")]),
        _f("b", dirs=[(2, "Same Name")]),
        _f("c", dirs=[(2, "Same Name")]),
    ]
    k = kisiler.hesapla(year_data(_es(fs)))
    assert k.yonetmen.person_id == 2 and k.yonetmen.films == 2
    assert k.yonetmen_diger == []  # id 1 tek film: eşik altı


def test_kisiler_exposes_id_portrait_and_runners_up():
    fs = [
        _f("a", dirs=[(1, "D1")], cast=[(11, "A1"), (12, "A2")]),
        _f("b", dirs=[(1, "D1")], cast=[(11, "A1"), (12, "A2")]),
        _f("c", dirs=[(1, "D1"), (2, "D2")], cast=[(11, "A1"), (13, "A3")]),
        _f("d", dirs=[(2, "D2"), (3, "D3")], cast=[(12, "A2"), (13, "A3")]),
        _f("e", dirs=[(3, "D3")], cast=[(13, "A3")]),
        _f("f", dirs=[(4, "D4")], cast=[(14, "A4")]),
    ]
    k = kisiler.hesapla(year_data(_es(fs)))
    assert (k.yonetmen.name, k.yonetmen.person_id, k.yonetmen.films) == ("D1", 1, 3)
    assert k.yonetmen.has_portrait is True  # id 1 tek -> portre
    assert [(o.name, o.films, o.person_id) for o in k.yonetmen_diger] == [
        ("D2", 2, 2),
        ("D3", 2, 3),
    ]
    assert k.yonetmen_diger[0].has_portrait is False  # id 2 çift -> portresiz
    assert (k.oyuncu.name, k.oyuncu.films, k.oyuncu.person_id) == ("A1", 3, 11)  # eşitlikte ad
    assert [(o.name, o.films) for o in k.oyuncu_diger] == [("A2", 3), ("A3", 3)]
    assert len(k.yonetmen.film_refs) == 3


def test_kisiler_falls_back_to_names_for_old_data_and_merges_known_id():
    fs = [
        film("a", directors=["Old"], cast=["X"]),  # id'siz eski veri
        film("b", directors=["Old"], cast=["X"]),
    ]
    k = kisiler.hesapla(year_data(_es(fs)))
    assert k.yonetmen.name == "Old" and k.yonetmen.person_id is None
    assert k.yonetmen.has_portrait is False
    # karışık: id'li kayıt + aynı adlı id'siz kayıt tek kişi olur
    fs = [_f("a", dirs=[(5, "Mix")]), film("b", directors=["Mix"])]
    k = kisiler.hesapla(year_data(_es(fs)))
    assert k.yonetmen.films == 2 and k.yonetmen.person_id == 5


def test_stats_have_no_network_graph_anymore():
    st = compute(year_data(_es([film("a"), film("b")])))
    assert "ag" not in st.model_dump()


# --- people tablosu ve portre ucu ---
@pytest.fixture
def pclient(tmp_path):
    with TestClient(app) as c:
        calls: list[str] = []
        app.state.portreler = PortreStore(
            str(tmp_path), "https://img.test/t/p", transport=cdn(calls, jpeg(size=(30, 45)))
        )
        c.calls = calls
        with db.session_scope() as s:
            s.add(
                Person(
                    tmdb_person_id=990001, name="P", profile_path="/p1b2c3.jpg", updated_at=utcnow()
                )
            )
            s.add(
                Person(tmdb_person_id=990002, name="NoPic", profile_path=None, updated_at=utcnow())
            )
        yield c
        with db.session_scope() as s:
            for p in s.scalars(select(Person).where(Person.tmdb_person_id.in_([990001, 990002]))):
                s.delete(p)


def test_people_endpoint_serves_with_poster_rules(pclient):
    r = pclient.get(
        "/people/990001/w185.jpg", headers={"Origin": "https://finalcut.gokturkfulser.com"}
    )
    assert r.status_code == 200 and r.headers["content-type"] == "image/jpeg"
    assert r.headers["cache-control"].startswith("public, max-age=2592000")
    assert r.headers["access-control-allow-origin"] == "*"  # herkese açık görsel: sabit *
    r2 = pclient.get("/people/990001/w185.jpg", headers={"If-None-Match": r.headers["etag"]})
    assert r2.status_code == 304 and len(pclient.calls) == 1  # ikinci istek diskten
    assert (app.state.portreler.root / "w185" / "990001.jpg").is_file()
    assert "people" in str(app.state.portreler.root)


def test_people_endpoint_is_not_an_open_proxy(pclient):
    assert pclient.get("/people/12345678/w185.jpg").status_code == 404  # DB'de yok
    assert pclient.get("/people/990002/w185.jpg").status_code == 404  # profile_path yok
    assert pclient.get("/people/990001/w92.jpg").status_code == 404  # yalnızca w185
    assert pclient.get("/people/990001/w500.jpg").status_code == 404
    assert pclient.get("/people/990002/w185.jpg").json()["detail"]["code"] == "person_not_found"
    assert pclient.calls == []


def test_people_cache_is_separate_from_posters(tmp_path):
    from app.posters import PortreStore, PosterStore

    p, k = PosterStore(str(tmp_path), "http://x"), PortreStore(str(tmp_path), "http://x")
    assert k.root == tmp_path / "people" and p.root == tmp_path
    with pytest.raises(ValueError):
        k.al("w92", 1, "/abc123.jpg")  # portre yalnızca w185
    (tmp_path / "people" / "w185").mkdir(parents=True)
    f = tmp_path / "people" / "w185" / "1.jpg"
    f.write_bytes(b"x")
    assert p.boyut_toplami() == (0, 0)  # poster taraması portreye dokunmaz
    assert p.purge(0) == 0 and f.exists()


# --- film zenginleştirmede ve backfill'de kişi yazımı ---
def test_kisileri_yaz_upserts_and_keeps_known_portrait(database):
    data = {
        "director_people": [{"id": 1, "name": "D", "profile_path": "/d1d1d1.jpg"}],
        "cast_people": [{"id": 2, "name": "A", "profile_path": None}],
    }
    with db.session_scope() as s:
        assert kisileri_yaz(s, data) == 2
    # portre sonradan gelmezse (None) mevcut yol silinmez; ad güncellenir
    with db.session_scope() as s:
        kisileri_yaz(s, {"director_people": [{"id": 1, "name": "D2", "profile_path": None}]})
    with db.session_scope() as s:
        d = s.get(Person, 1)
        assert d.name == "D2" and d.profile_path == "/d1d1d1.jpg"
        assert s.get(Person, 2).profile_path is None


def _eski_film(slug, tid, **extra):
    return Film(
        letterboxd_slug=slug, title=slug, tmdb_id=tid, tmdb_type="movie",
        tmdb_json={"poster_path": "/old123.jpg", "runtime": 100, **extra},
        poster_dominant="#aa0000", poster_palette=["#aa0000"], poster_hue=0.0,
        poster_lightness=0.3, poster_saturation=0.8, poster_gray=False, poster_colors_at=utcnow(),
    )  # fmt: skip


def _handler(calls):
    def h(req: httpx.Request) -> httpx.Response:
        tid = int(req.url.path.rsplit("/", 1)[1])
        calls.append(tid)
        if tid == 404:
            return httpx.Response(404, json={})
        return httpx.Response(
            200,
            json={
                "poster_path": "/old123.jpg", "runtime": 101,
                "credits": {
                    "crew": [{"id": 700 + tid, "name": f"Dir{tid}", "job": "Director",
                              "profile_path": f"/dir{tid}abc.jpg"}],
                    "cast": [{"id": 800 + tid, "name": f"Act{tid}", "profile_path": None}],
                },
            },
        )  # fmt: skip

    return h


def test_backfill_fills_missing_films_only_and_keeps_poster_colors(database):
    with db.session_scope() as s:
        s.add_all(
            [
                _eski_film("eski1", 1),
                _eski_film("eski2", 2),
                _eski_film("dolu", 3, director_people=[], cast_people=[]),
                _eski_film("yok", 404),
                Film(letterboxd_slug="zenginsiz", title="z", tmdb_id=5),  # tmdb_json yok
            ]
        )
    assert people_backfill_ozeti()["films_missing_people"] == 3
    calls: list[int] = []
    out = backfill_people(tmdb_client(_handler(calls)), limit=None)
    assert out == {"todo": 3, "updated": 2, "not_found": 1, "failed": 0}
    assert sorted(calls) == [1, 2, 404]  # dolu film ve tmdb_json'suz film istek almaz
    with db.session_scope() as s:
        f = s.get(Film, "eski1")
        assert f.tmdb_json["cast_people"][0]["id"] == 801 and f.tmdb_json["runtime"] == 101
        assert f.poster_dominant == "#aa0000" and f.poster_colors_at is not None  # korundu
        assert s.get(Person, 701).profile_path == "/dir1abc.jpg"
        assert s.get(Person, 801).profile_path is None
        assert s.get(Film, "yok").tmdb_json["cast_people"] == []  # işaretlendi
    oz = people_backfill_ozeti()
    assert oz["films_missing_people"] == 0 and oz["people"] == 4 and oz["people_with_portrait"] == 2
    # ikinci tur: yapacak iş yok, TMDB'ye istek yok
    calls.clear()
    assert backfill_people(tmdb_client(_handler(calls)), limit=None)["todo"] == 0
    assert calls == []


def test_backfill_dry_run_and_limit_and_poster_change(database):
    with db.session_scope() as s:
        s.add_all([_eski_film(f"f{i}", i + 1) for i in range(5)])
    calls: list[int] = []
    out = backfill_people(tmdb_client(_handler(calls)), limit=2, dry_run=True)
    assert out["todo"] == 2 and out["updated"] == 0 and calls == []
    out = backfill_people(tmdb_client(_handler(calls)), limit=2)
    assert out["updated"] == 2 and len(calls) == 2
    assert people_backfill_ozeti()["films_missing_people"] == 3


def test_backfill_transient_error_retries_next_round(database):
    with db.session_scope() as s:
        s.add(_eski_film("e", 9))
    out = backfill_people(tmdb_client(lambda r: httpx.Response(500, json={})), limit=None)
    assert out["failed"] == 1 and out["updated"] == 0
    assert people_backfill_ozeti()["films_missing_people"] == 1  # işaretlenmedi: yeniden denenir


def test_worker_backfill_runs_only_when_enabled_and_idle(database):
    from app.config import Settings
    from app.worker import Worker

    with db.session_scope() as s:
        s.add(_eski_film("w", 7))
    calls: list[int] = []
    kapali = Worker(
        Settings(worker_enabled=False, tmdb_api_key="k", people_backfill_enabled=False),
        tmdb_factory=lambda: tmdb_client(_handler(calls)),
    )
    assert kapali.maybe_backfill_people(force=True) is None and calls == []
    acik = Worker(
        Settings(worker_enabled=False, tmdb_api_key="k"),
        tmdb_factory=lambda: tmdb_client(_handler(calls)),
    )
    out = acik.maybe_backfill_people(force=True)
    assert out["updated"] == 1 and calls == [7]
    assert acik._last_people is None  # iş sürdü: duraklayıp sonraki tur
    assert acik.maybe_backfill_people() is None  # duraklama (ve açılış gecikmesi) sürüyor
    acik._people_not_before = 0
    assert acik.maybe_backfill_people()["todo"] == 0
    assert acik._last_people is not None  # iş bitti: aralığa girer
    assert acik.maybe_backfill_people() is None


def test_film_info_exposes_people_refs():
    from app.main import _film_info

    f = Film(
        letterboxd_slug="s", title="S", tmdb_id=1,
        tmdb_json={
            "directors": ["D"], "cast": ["A"],
            "director_people": [{"id": 1, "name": "D", "profile_path": "/d.jpg"}],
            "cast_people": [{"id": 2, "name": "A", "profile_path": None}],
        },
    )  # fmt: skip
    info = _film_info(f)
    assert info.director_people == [PersonRef(id=1, name="D", has_portrait=True)]
    assert info.cast_people == [PersonRef(id=2, name="A", has_portrait=False)]
    assert _film_info(Film(letterboxd_slug="o", title="O")).cast_people == []


def test_jpeg_helper_is_valid():
    assert Image.open(__import__("io").BytesIO(jpeg())).format == "JPEG"


def test_refresh_drops_people_not_updated_for_180_days(database):
    import datetime as dt

    from app.importer import refresh_stale_tmdb

    with db.session_scope() as s:
        s.add(Person(tmdb_person_id=1, name="old", profile_path="/o1o1o1.jpg",
                     updated_at=utcnow() - dt.timedelta(days=200)))  # fmt: skip
        s.add(Person(tmdb_person_id=2, name="new", profile_path=None, updated_at=utcnow()))
    refresh_stale_tmdb(tmdb_client(), refresh_days=150, delete_days=180, limit=10)
    with db.session_scope() as s:
        assert s.get(Person, 1) is None and s.get(Person, 2) is not None
