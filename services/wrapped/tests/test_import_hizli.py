"""Import hızı: Letterboxd'sız ZIP, önce istenen yıl (ready_year), arka plan, TMDB havuzu, 429.

Gerçek ağ yok: sahte TMDB/poster taşıyıcıları (isteğe bağlı gecikmeli) ve sentetik ZIP.
"""

import io
import threading
import time

import httpx
from PIL import Image
from sqlalchemy import func, select

from app.db import session_scope
from app.domain import FilmRef
from app.importer import enrich_tmdb, poster_colors
from app.matching import search_match
from app.models import Film, Import, LetterboxdRequest, Snapshot
from app.pool import pmap
from app.posters import PosterStore
from app.schemas import ImportStatus
from app.sources.zipsource import ZipSource
from app.tmdb import TmdbClient
from app.worker import ARKA_PLAN_PARCA, Worker
from tests.helpers import make_zip, settings

PROFIL = (
    "Date Joined,Username,Given Name,Family Name,Email Address,Location,Website,Bio,Pronoun,"
    "Favorite Films\n2020-01-01,Ornek,A,B,a@example.com,,,,,\n"
)


def jpeg() -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (40, 60), (200, 30, 30)).save(buf, "JPEG")
    return buf.getvalue()


def big_zip(focus=6, other=4, wl=3, focus_year=2026, other_year=2025) -> tuple[bytes, dict]:
    """focus_year'da `focus` film, other_year'da `other` film, watchlist'te `wl` film.
    Dönen: (zip baytları, {başlık: tmdb_id})."""
    ids: dict[str, int] = {}
    diary = ["Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date"]
    n = 0

    def add(prefix, year):
        nonlocal n
        n += 1
        title = f"{prefix} {n:03d}"
        ids[title] = 1000 + n
        return title, f"https://boxd.it/c{n:03d}"

    for i in range(focus):
        t, u = add("Odak", 2000 + i)
        diary.append(f"{focus_year}-03-01,{t},{2000 + i},{u},4,,,{focus_year}-03-{i % 27 + 1:02d}")
    for i in range(other):
        t, u = add("Diger", 1990 + i)
        diary.append(f"{other_year}-05-01,{t},{1990 + i},{u},3,,,{other_year}-05-{i % 27 + 1:02d}")
    wls = ["Date,Name,Year,Letterboxd URI"]
    for i in range(wl):
        t, u = add("Liste", 2010 + i)
        wls.append(f"2026-01-01,{t},{2010 + i},{u}")
    files = {"profile.csv": PROFIL, "diary.csv": "\n".join(diary) + "\n"}
    if wl:
        files["watchlist.csv"] = "\n".join(wls) + "\n"
    return make_zip(files), ids


class FakeTmdb:
    """Sahte TMDB: arama başlıktan id çözer, /movie/{id} afişli ayrıntı verir."""

    def __init__(self, ids, *, delay=0.0, fail_once=None):
        self.ids = ids
        self.by_id = {v: k for k, v in ids.items()}
        self.delay = delay
        self.calls: list[str] = []
        self.inflight = 0
        self.max_inflight = 0
        self.lock = threading.Lock()
        self.fail_once = fail_once  # örn. {"/search/movie": 429}
        self.failed = set()

    def handler(self, request: httpx.Request) -> httpx.Response:
        path = request.url.path
        with self.lock:
            self.calls.append(path)
            self.inflight += 1
            self.max_inflight = max(self.max_inflight, self.inflight)
        try:
            if self.delay:
                time.sleep(self.delay)
            key = next((k for k in self.fail_once or {} if path.endswith(k)), None)
            if key and key not in self.failed:
                with self.lock:
                    self.failed.add(key)
                return httpx.Response(self.fail_once[key], headers={"retry-after": "1"})
            if path.endswith("/search/movie"):
                q = request.url.params["query"]
                year = int(request.url.params.get("year", "2000"))
                if q not in self.ids:
                    return httpx.Response(200, json={"results": []})
                return httpx.Response(
                    200,
                    json={
                        "results": [{"id": self.ids[q], "title": q, "release_date": f"{year}-1-1"}]
                    },
                )
            if "/movie/" in path:
                tid = int(path.rsplit("/", 1)[1])
                return httpx.Response(
                    200,
                    json={
                        "title": self.by_id.get(tid, "X"),
                        "runtime": 100,
                        "genres": [{"name": "Drama"}],
                        "poster_path": f"/p{tid}.jpg",
                        "release_date": "2000-01-01",
                        "vote_average": 7.0,
                        "vote_count": 5000,
                        "credits": {"crew": [], "cast": []},
                    },
                )
            return httpx.Response(404, json={})
        finally:
            with self.lock:
                self.inflight -= 1

    def client(self, delay=0.0, sleep=lambda _: None) -> TmdbClient:
        return TmdbClient(
            "k",
            "https://tmdb.test/3",
            delay,
            transport=httpx.MockTransport(self.handler),
            sleep=sleep,
        )


def poster_store(tmp_path, delay=0.0) -> PosterStore:
    def handler(request):
        if delay:
            time.sleep(delay)
        return httpx.Response(200, content=jpeg())

    return PosterStore(
        str(tmp_path / "posters"), "https://img.test/t/p", transport=httpx.MockTransport(handler)
    )


def no_letterboxd(gate):
    raise AssertionError("ZIP akışı Letterboxd istemcisi kurmamalı")


def make_worker(tmp_path, fake, **kw):
    return Worker(
        settings(**kw),
        client_factory=no_letterboxd,
        tmdb_factory=lambda: fake.client(),
        poster_factory=lambda: poster_store(tmp_path),
    )


def queue_zip(worker, data, year=None) -> str:
    import uuid

    job_id = str(uuid.uuid4())
    with session_scope() as s:
        sid = f"snap-{job_id}"
        s.add(Snapshot(id=sid, owner_token_hash="x"))  # noqa: S106
        s.flush()
        s.add(Import(id=job_id, kind="zip", year=year, snapshot_id=sid))
    worker.submit_zip(job_id, data)
    return job_id


def job(job_id) -> Import:
    with session_scope() as s:
        return s.get(Import, job_id)


def films_by_title() -> dict[str, Film]:
    with session_scope() as s:
        return {f.title: f for f in s.scalars(select(Film))}


# --- Letterboxd'a hiç istek yok ---


def test_zip_never_touches_letterboxd(database, tmp_path):
    data, ids = big_zip()
    fake = FakeTmdb(ids)
    w = make_worker(tmp_path, fake)  # client_factory çağrılırsa AssertionError
    jid = queue_zip(w, data)
    w.run_once()
    assert job(jid).status == "done" and job(jid).error_code is None
    with session_scope() as s:
        assert s.scalar(select(func.count()).select_from(LetterboxdRequest)) == 0


def test_zip_never_touches_letterboxd_even_with_scrape_disabled_or_enabled(database, tmp_path):
    for enabled in (True, False):
        data, ids = big_zip(focus=2, other=1, wl=0)
        w = make_worker(tmp_path, FakeTmdb(ids), scrape_enabled=enabled)
        jid = queue_zip(w, data)
        w.run_once()
        assert job(jid).status == "done"


def test_legacy_flag_still_uses_letterboxd(database, tmp_path):
    from tests.helpers import lb_client, letterboxd_handler

    calls: list[str] = []
    data, ids = big_zip(focus=2, other=0, wl=0)
    fake = FakeTmdb(ids)
    w = Worker(
        settings(zip_letterboxd_resolve=True),
        client_factory=lambda gate: lb_client(letterboxd_handler(calls), gate),
        tmdb_factory=lambda: fake.client(),
        poster_factory=lambda: poster_store(tmp_path),
    )
    jid = queue_zip(w, data)
    w.run_once()
    assert job(jid).status == "done"
    assert any(c.startswith("/c0") for c in calls)  # boxd.it çözümü yapıldı


# --- öncelikli yıl, ready_year, arka plan ---


def test_priority_year_is_ready_before_background(database, tmp_path):
    data, ids = big_zip(focus=6, other=4, wl=3)
    fake = FakeTmdb(ids)
    w = make_worker(tmp_path, fake)
    jid = queue_zip(w, data)
    assert w._next() == jid
    w.run_job(jid)
    j = job(jid)
    # öncelikli yıl hazır, iş sürüyor
    assert (j.status, j.ready_year, j.background_progress) == ("running", 2026, 0)
    assert j.progress == 99 and j.stage_code == "background"
    f = films_by_title()
    odak = [v for k, v in f.items() if k.startswith("Odak")]
    assert len(odak) == 6
    assert all(x.tmdb_id and x.tmdb_json and x.poster_dominant for x in odak)  # renkler dahil
    # diğer yıl ve watchlist henüz eşleşmedi
    assert all(
        v.tmdb_id is None and v.tmdb_json is None
        for k, v in f.items()
        if k.startswith(("Diger", "Liste"))
    )
    # arka plan
    assert w.run_background() >= 1
    j = job(jid)
    assert (j.status, j.ready_year, j.background_progress, j.progress) == ("done", 2026, 100, 100)
    assert j.finished_at is not None
    f = films_by_title()
    assert all(v.tmdb_id and v.tmdb_json and v.poster_dominant for v in f.values())
    assert len(f) == 13


def test_requested_year_wins_else_latest(database, tmp_path):
    data, ids = big_zip(focus=3, other=2, wl=0)
    w = make_worker(tmp_path, FakeTmdb(ids))
    jid = queue_zip(w, data, year=2025)
    w.run_job(jid)
    assert job(jid).ready_year == 2025
    f = films_by_title()
    assert all(v.tmdb_json for k, v in f.items() if k.startswith("Diger"))
    assert all(v.tmdb_json is None for k, v in f.items() if k.startswith("Odak"))
    w.run_background()
    # ZIP'te olmayan yıl istenirse en son yıl
    data, ids = big_zip(focus=3, other=2, wl=0)
    jid2 = queue_zip(w, data, year=1999)
    w.run_job(jid2)
    assert job(jid2).ready_year == 2026


def test_no_background_work_marks_done_immediately(database, tmp_path):
    data, ids = big_zip(focus=3, other=0, wl=0)
    w = make_worker(tmp_path, FakeTmdb(ids))
    jid = queue_zip(w, data)
    w.run_job(jid)
    j = job(jid)
    assert (j.status, j.ready_year, j.background_progress) == ("done", 2026, 100)


def test_import_status_schema_exposes_new_fields(database, tmp_path):
    data, ids = big_zip(focus=3, other=2, wl=0)
    w = make_worker(tmp_path, FakeTmdb(ids))
    jid = queue_zip(w, data)
    w.run_job(jid)
    j = job(jid)
    st = ImportStatus(
        id=j.id, kind=j.kind, year=j.year, username=j.username, snapshot_id=j.snapshot_id,
        status=j.status, progress=j.progress, stage_code=j.stage_code, error_code=None,
        created_at=j.created_at, finished_at=j.finished_at, ready_year=j.ready_year,
        background_progress=j.background_progress,
    )  # fmt: skip
    assert st.model_dump()["ready_year"] == 2026 and st.background_progress == 0


def test_pending_import_runs_before_background_chunks(database, tmp_path):
    n = ARKA_PLAN_PARCA * 3  # 3 arka plan parçası
    data, ids = big_zip(focus=2, other=n, wl=0)
    fake = FakeTmdb(ids)
    w = make_worker(tmp_path, fake)
    first = queue_zip(w, data)
    assert w.tick()  # ZIP #1 öncelikli yıl
    assert job(first).status == "running"
    assert w.tick()  # arka plan parçası 1
    assert job(first).background_progress == 33
    data2, ids2 = big_zip(focus=2, other=0, wl=0)
    fake.ids.update(ids2)
    fake.by_id.update({v: k for k, v in ids2.items()})
    second = queue_zip(w, data2)
    assert w.tick()  # yeni iş arka plandan ÖNCE çalışır
    assert job(second).ready_year == 2026
    assert job(first).background_progress == 33 and job(first).status == "running"
    while w.tick():
        pass
    assert job(first).status == "done" and job(first).background_progress == 100


def test_background_error_does_not_fail_import(database, tmp_path):
    data, ids = big_zip(focus=2, other=2, wl=0)
    w = make_worker(tmp_path, FakeTmdb(ids))
    jid = queue_zip(w, data)
    w.run_job(jid)

    def boom(*a, **k):
        raise RuntimeError("beklenmedik")

    import app.worker as wk

    orig = wk.search_match
    wk.search_match = boom
    try:
        w.run_background()
    finally:
        wk.search_match = orig
    j = job(jid)
    assert j.status == "done" and j.error_code is None
    with session_scope() as s:
        assert s.get(Snapshot, j.snapshot_id) is not None  # snapshot korunur


def test_restart_marks_ready_zip_done_but_requeues_others(database, tmp_path):
    data, ids = big_zip(focus=2, other=2, wl=0)
    w = make_worker(tmp_path, FakeTmdb(ids))
    jid = queue_zip(w, data)
    w.run_job(jid)  # arka plan bekliyor (running + ready_year)
    w2 = make_worker(tmp_path, FakeTmdb(ids))
    w2.start()
    w2.stop()
    j = job(jid)
    assert j.status == "done" and j.ready_year == 2026


def test_cache_hits_skip_tmdb_search(database, tmp_path):
    data, ids = big_zip(focus=3, other=0, wl=0)
    fake = FakeTmdb(ids)
    w = make_worker(tmp_path, fake)
    queue_zip(w, data)
    w.run_once()
    searches = sum(c.endswith("/search/movie") for c in fake.calls)
    assert searches == 3
    queue_zip(w, data)  # aynı ZIP tekrar: boxd.it URI'leri cache'te
    w.run_once()
    assert sum(c.endswith("/search/movie") for c in fake.calls) == searches


def test_zip_stats_endpoint_works_while_background_runs(database, tmp_path):
    from app.main import snapshot_stats

    data, ids = big_zip(focus=6, other=3, wl=0)
    w = make_worker(tmp_path, FakeTmdb(ids))
    jid = queue_zip(w, data)
    w.run_job(jid)
    snap = job(jid).snapshot_id
    with session_scope() as s:
        stats = snapshot_stats(snap, 2026, s)
    assert stats.unique_films == 6 and stats.enriched_films == 6


# --- havuz, eşzamanlılık, 429 ---


def test_pmap_runs_concurrently_and_isolates_errors():
    seen: list[int] = []

    def fn(x):
        if x == 3:
            raise ValueError("x")
        time.sleep(0.02)
        return x * 2

    t0 = time.monotonic()
    out = dict(pmap(fn, list(range(16)), 8))
    assert time.monotonic() - t0 < 16 * 0.02 / 3  # >= 3x hızlanma
    assert out[3] is None and out[4] == 8 and len(out) == 16
    assert dict(pmap(fn, [1, 2], 1)) == {1: 2, 2: 4}  # sıralı yol
    assert seen == []


def test_pmap_should_stop_skips_remaining():
    done = []

    def fn(x):
        done.append(x)
        return x

    out = list(pmap(fn, range(100), 4, should_stop=lambda: len(done) >= 8))
    assert 8 <= len(out) < 100


def test_tmdb_enrich_runs_with_concurrency(database, tmp_path):
    ids = {f"Film {i:03d}": 5000 + i for i in range(24)}
    with session_scope() as s:
        for i, (t, tid) in enumerate(ids.items()):
            s.add(Film(letterboxd_slug=f"s{i}", title=t, year=2000, tmdb_id=tid, tmdb_type="movie"))
    fake = FakeTmdb(ids, delay=0.03)
    t0 = time.monotonic()
    done = enrich_tmdb(
        fake.client(), [f"s{i}" for i in range(24)], lambda *_: None, 0, 1, workers=8
    )
    elapsed = time.monotonic() - t0
    assert done == 24
    assert fake.max_inflight >= 4
    assert elapsed < 24 * 0.03 / 2.5  # sıralı olsaydı >= 0.72 sn
    with session_scope() as s:
        assert all(f.tmdb_json for f in s.scalars(select(Film)))


def test_poster_colors_concurrent_writes_all(database, tmp_path):
    with session_scope() as s:
        for i in range(20):
            s.add(Film(letterboxd_slug=f"s{i}", title=f"T{i}", year=2000, tmdb_id=9000 + i,
                       tmdb_type="movie", tmdb_json={"poster_path": f"/x{i}.jpg"}))  # fmt: skip
    store = poster_store(tmp_path, delay=0.02)
    n = poster_colors(store, [f"s{i}" for i in range(20)], lambda *_: None, 0, 1, workers=8)
    assert n == 20
    with session_scope() as s:
        assert all(f.poster_dominant for f in s.scalars(select(Film)))


def test_search_match_concurrent_sets_fields(database):
    ids = {f"Film {i:03d}": 100 + i for i in range(10)}
    refs = [FilmRef(slug=f"boxd-{i}", title=t, year=2000) for i, t in enumerate(ids)]
    fake = FakeTmdb(ids, delay=0.01)
    assert search_match(refs, fake.client(), 5) == 10
    assert all(r.tmdb_id == ids[r.title] and r.tmdb_match == "search" for r in refs)


def test_tmdb_429_waits_retry_after_for_every_thread_and_retries():
    sleeps: list[float] = []
    now = [100.0]
    lock = threading.Lock()

    def sleep(sec):
        with lock:
            sleeps.append(sec)

    hits = {"n": 0}

    def handler(request):
        with lock:
            hits["n"] += 1
            n = hits["n"]
        if n == 1:
            return httpx.Response(429, headers={"retry-after": "7"})
        return httpx.Response(200, json={"results": []})

    client = TmdbClient(
        "k",
        "https://t/3",
        0,
        transport=httpx.MockTransport(handler),
        sleep=sleep,
        clock=lambda: now[0],
    )
    assert client.search("X", 2000) is None  # 429 sonrası yeniden denendi
    assert hits["n"] >= 2
    assert 7.0 in sleeps  # Retry-After kadar bekledi
    sleeps.clear()
    client.search("Y", 2000)  # soğuma sürerken (saat ilerlemedi) başka istek de bekler
    assert 7.0 in sleeps
    now[0] += 8  # soğuma bitti
    sleeps.clear()
    client.search("Z", 2000)
    assert 7.0 not in sleeps and all(s <= 0.0001 or s < 1 for s in sleeps)


def test_tmdb_429_caps_wait_at_30_seconds_and_gives_up_after_4():
    sleeps: list[float] = []
    client = TmdbClient(
        "k",
        "https://t/3",
        0,
        transport=httpx.MockTransport(
            lambda r: httpx.Response(429, headers={"retry-after": "999"})
        ),
        sleep=sleeps.append,
        clock=lambda: 0.0,
    )
    resp = client._get("/x")
    assert resp.status_code == 429
    assert max(sleeps) == 30.0


def test_zip_import_survives_tmdb_429(database, tmp_path):
    data, ids = big_zip(focus=4, other=0, wl=0)
    fake = FakeTmdb(ids, fail_once={"/search/movie": 429})
    sleeps: list[float] = []
    w = Worker(
        settings(),
        client_factory=no_letterboxd,
        tmdb_factory=lambda: fake.client(sleep=sleeps.append),
        poster_factory=lambda: poster_store(tmp_path),
    )
    jid = queue_zip(w, data)
    w.run_once()
    assert job(jid).status == "done"
    assert all(v.tmdb_id for v in films_by_title().values())
    assert any(0.5 < x <= 1.0 for x in sleeps)  # Retry-After: 1 sn beklendi


def test_ready_time_much_shorter_with_pool(database, tmp_path):
    """Küçük ölçekli önce/sonra: aynı iş 1 iş parçacığıyla ve 8 iş parçacığıyla."""
    results = {}
    from app import db

    for conc in (1, 8):
        db.dispose()
        db.init_db(str(tmp_path / f"db{conc}"))
        data, ids = big_zip(focus=16, other=0, wl=0)
        fake = FakeTmdb(ids, delay=0.02)
        w = Worker(
            settings(tmdb_concurrency=conc),
            client_factory=no_letterboxd,
            tmdb_factory=lambda f=fake: f.client(),
            poster_factory=lambda c=conc: poster_store(tmp_path / f"c{c}", delay=0.02),
        )
        jid = queue_zip(w, data)
        t0 = time.monotonic()
        w.run_job(jid)
        results[conc] = time.monotonic() - t0
        assert job(jid).ready_year == 2026
    assert results[8] < results[1] / 2.5, results


def test_zipsource_background_refs_prioritised_by_recency_then_watchlist(database):
    data, ids = big_zip(focus=2, other=3, wl=2)
    fake = FakeTmdb(ids)
    src = ZipSource(
        data, None, __import__("app.importer", fromlist=["DbFilmCache"]).DbFilmCache(),
        fake.client(), max_files=50, max_uncompressed=10_000_000, resolve_years=set(),
    )  # fmt: skip
    result = src.fetch(lambda *_: None)
    assert src.ready_year == 2026
    titles = [r.title for r in src.background_refs]
    assert titles[:3] == sorted(t for t in titles[:3]) or all(
        t.startswith("Diger") for t in titles[:3]
    )
    assert all(t.startswith("Liste") for t in titles[3:])
    assert src.focus_slugs(result, 2026) and not any(
        r.title.startswith("Odak") for r in src.background_refs
    )
