"""Scrape akışı, birleştirme kuralı, idempotentlik, hata kodları (ağ yok: sahte taşıyıcılar)."""

import uuid

from sqlalchemy import func, select

from app.db import session_scope
from app.importer import DbFilmCache
from app.models import DiaryEntry, Film, Import, LikeItem, RatingItem, Snapshot, WatchlistItem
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


def make_worker(calls, **kw):
    return Worker(
        settings(),
        client_factory=lambda gate: lb_client(letterboxd_handler(calls, **kw), gate),
        tmdb_factory=lambda: tmdb_client(key=""),
    )


def queue(kind="scrape", username="ornek", year=2026) -> str:
    job_id = str(uuid.uuid4())
    with session_scope() as s:
        snapshot_id = None
        if kind == "zip":
            snapshot_id = f"snap-{job_id}"
            s.add(Snapshot(id=snapshot_id, owner_token_hash="x"))  # noqa: S106
            s.flush()
        s.add(Import(id=job_id, kind=kind, username=username, year=year, snapshot_id=snapshot_id))
    return job_id


def status(job_id):
    with session_scope() as s:
        j = s.get(Import, job_id)
        return j.status, j.error_code, j.progress


def count(model, **where):
    with session_scope() as s:
        q = select(func.count()).select_from(model)
        for k, v in where.items():
            q = q.where(getattr(model, k) == v)
        return s.scalar(q)


def _films():
    with session_scope() as s:
        return list(s.scalars(select(Film)))


def make_tmdb_worker(calls, tmdb_calls=None, **kw):
    return Worker(
        settings(),
        client_factory=lambda gate: lb_client(letterboxd_handler(calls), gate),
        tmdb_factory=lambda: tmdb_client(tmdb_search_handler(tmdb_calls, **kw), key="k"),
    )


def test_scrape_happy_path_makes_zero_film_page_requests(database):
    calls: list[str] = []
    job = queue()
    assert make_tmdb_worker(calls).run_once()
    assert status(job) == ("done", None, 100)
    assert count(DiaryEntry) == 6  # 4 + 2 (iki sayfa)
    assert count(WatchlistItem) == 0  # scrape watchlist almaz
    # yalnızca diary sayfaları: film sayfası ve watchlist isteği YOK
    assert len(calls) == 2 and all("/diary/films/for/" in c for c in calls)
    assert not [c for c in calls if c.startswith("/film/") or "/watchlist/" in c]
    films = _films()
    assert all(f.tmdb_id == 1580542 and f.tmdb_match == "search" for f in films)
    assert all(f.tmdb_match_confidence == 0.95 and f.tmdb_json for f in films)


def test_second_scrape_uses_cache_not_tmdb_search(database):
    queue()
    make_tmdb_worker([]).run_once()
    tmdb_calls: list[str] = []
    queue(year=2026)
    make_tmdb_worker([], tmdb_calls).run_once()
    assert not [c for c in tmdb_calls if c.endswith("/search/movie")]  # slug cache'ten


def test_title_year_cache_before_search(database):
    """Cache'te başlık+yıl tek eşleşmeyle tmdb_id varsa TMDB araması yapılmaz."""
    with session_scope() as s:
        s.add(Film(letterboxd_slug="eski-slug", title="Those Who Whistle After Dark", year=2025,
                   tmdb_id=42, tmdb_type="movie", tmdb_match="letterboxd"))  # fmt: skip
    tmdb_calls: list[str] = []
    queue()
    make_tmdb_worker([], tmdb_calls).run_once()
    films = {f.letterboxd_slug: f for f in _films()}
    assert any(f.tmdb_id == 42 for f in films.values() if f.letterboxd_slug != "eski-slug")


def test_low_confidence_search_stays_unmatched_with_candidate(database):
    queue()
    make_tmdb_worker([], year_offset=3).run_once()  # yıl 3 sapık -> güven 0.5 < 0.7
    films = _films()
    assert films and all(f.tmdb_id is None and f.tmdb_match is None for f in films)
    assert all(f.tmdb_candidate_id == 1580542 and f.tmdb_candidate_score == 0.5 for f in films)


def test_year_off_by_one_is_accepted_at_threshold(database):
    queue()
    make_tmdb_worker([], year_offset=1).run_once()
    assert all(f.tmdb_id == 1580542 and f.tmdb_match_confidence == 0.7 for f in _films())


def test_reimport_is_idempotent(database):
    for _ in range(2):
        queue()
        make_worker([]).run_once()
    assert count(DiaryEntry) == 6
    assert count(WatchlistItem) == 0
    assert count(Film) == len({f.letterboxd_slug for f in _films()})


def test_blocked_403_marks_failed(database):
    job = queue()
    make_worker([], diary_status=403).run_once()
    assert status(job)[:2] == ("failed", "letterboxd_blocked")
    assert count(DiaryEntry) == 0


def test_cloudflare_challenge_page_on_200_is_blocked(database):
    import httpx

    w = Worker(
        settings(),
        client_factory=lambda gate: lb_client(
            lambda r: httpx.Response(200, text="<html><title>Just a moment...</title></html>"),
            gate,
        ),
        tmdb_factory=lambda: tmdb_client(key=""),
    )
    job = queue()
    w.run_once()
    assert status(job)[:2] == ("failed", "letterboxd_blocked")


def test_missing_profile_and_empty_year(database):
    import httpx

    def not_found(r):
        return httpx.Response(404, text="yok")

    def empty(r):
        return httpx.Response(200, text="<html><body><table></table></body></html>")

    for handler, code in ((not_found, "profile_not_found"), (empty, "year_empty")):
        w = Worker(
            settings(),
            client_factory=lambda gate, h=handler: lb_client(h, gate),
            tmdb_factory=lambda: tmdb_client(key=""),
        )
        job = queue()
        w.run_once()
        assert status(job)[:2] == ("failed", code)


def test_private_profile(database):
    import httpx

    def private(r):
        return httpx.Response(200, text="<html><body><p>This profile is private.</p></body></html>")

    w = Worker(
        settings(),
        client_factory=lambda gate: lb_client(private, gate),
        tmdb_factory=lambda: tmdb_client(key=""),
    )
    job = queue()
    w.run_once()
    assert status(job)[:2] == ("failed", "profile_private")


def test_backoff_on_429_then_succeeds(database):
    import httpx

    hits = {"n": 0}
    base = letterboxd_handler([])

    def flaky(r):
        if "/diary/" in r.url.path and hits["n"] < 2:
            hits["n"] += 1
            return httpx.Response(429, headers={"retry-after": "1"})
        return base(r)

    w = Worker(
        settings(),
        client_factory=lambda gate: lb_client(flaky, gate),
        tmdb_factory=lambda: tmdb_client(key=""),
    )
    job = queue()
    w.run_once()
    assert status(job)[:2] == ("done", None)
    assert hits["n"] == 2


def run_zip(files=SYNTH_ZIP, worker=None):
    w = worker or make_worker([])
    job = queue(kind="zip", username=None, year=None)
    w.submit_zip(job, make_zip(files))
    with session_scope() as s:
        snapshot_id = s.get(Import, job).snapshot_id
    w.run_once()
    return job, snapshot_id


def test_zip_never_touches_scrape_data_even_with_same_username(database):
    """ZIP'teki profile.csv adı "Ornek"; scrape verisi de "ornek". Birbirine karışmaz."""
    queue()
    make_worker([]).run_once()
    before = count(DiaryEntry, source="scrape"), count(WatchlistItem, source="scrape")
    job, snapshot_id = run_zip()
    assert status(job)[:2] == ("done", None)
    assert (count(DiaryEntry, source="scrape"), count(WatchlistItem, source="scrape")) == before
    assert count(DiaryEntry, source="zip") == 3
    assert count(DiaryEntry, snapshot_id=snapshot_id) == 3
    assert count(WatchlistItem, snapshot_id=snapshot_id) == 1
    assert count(RatingItem, snapshot_id=snapshot_id) == 2
    assert count(LikeItem, snapshot_id=snapshot_id) == 1
    with session_scope() as s:
        assert s.get(Snapshot, snapshot_id).display_username == "ornek"


def test_scrape_reimport_ignores_zip_snapshots(database):
    job, snapshot_id = run_zip()
    queue()
    make_worker([]).run_once()
    queue()
    make_worker([]).run_once()  # ikinci kez: idempotent
    assert count(DiaryEntry, source="scrape") == 6
    assert count(DiaryEntry, snapshot_id=snapshot_id) == 3


def test_each_zip_upload_is_a_separate_snapshot(database):
    _, s1 = run_zip()
    _, s2 = run_zip()
    assert s1 != s2
    assert count(DiaryEntry, snapshot_id=s1) == 3 and count(DiaryEntry, snapshot_id=s2) == 3


def test_failed_zip_leaves_no_snapshot(database):
    job, snapshot_id = run_zip({"diary.csv": "x"})
    assert status(job)[:2] == ("failed", "zip_invalid")
    with session_scope() as s:
        assert s.get(Snapshot, snapshot_id) is None
        assert s.get(Import, job).snapshot_id is None


def test_zip_matches_films_in_cache_by_title_and_year(database):
    """Sıra: önce cache'te başlık+yıl; eşleşen için boxd.it isteği atılmaz."""
    queue()
    make_worker([]).run_once()  # scrape: films cache'i dolar
    with session_scope() as s:
        film = s.scalars(select(Film).where(~Film.letterboxd_slug.startswith("boxd-"))).first()
        title, year, slug = film.title, film.year, film.letterboxd_slug
    csv_diary = (
        "Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date\n"
        f'2026-03-02,"{title}",{year},https://boxd.it/zzz9,4,,,2026-03-01\n'
    )
    files = {k: v for k, v in SYNTH_ZIP.items() if k in ("profile.csv",)} | {"diary.csv": csv_diary}
    calls: list[str] = []
    w = make_worker(calls)
    job, snapshot_id = run_zip(files, w)
    assert status(job)[:2] == ("done", None)
    assert "/zzz9" not in calls
    with session_scope() as s:
        entry = s.scalars(select(DiaryEntry).where(DiaryEntry.snapshot_id == snapshot_id)).one()
        assert entry.film_slug == slug
        assert s.get(Film, slug).letterboxd_uri == "https://boxd.it/zzz9"


def test_restart_requeues_running_and_fails_lost_zip(database):
    job = queue()
    with session_scope() as s:
        s.get(Import, job).status = "running"
    w = make_worker([])
    w.start()
    w.stop()
    zjob = queue(kind="zip", username=None, year=None)  # payload yok (bellekte tutulur)
    w2 = make_worker([])
    w2.run_once()  # önce eski scrape
    w2.run_once()
    assert status(zjob)[:2] == ("failed", "zip_lost")


def test_db_film_cache(database):
    queue()
    make_tmdb_worker([]).run_once()
    cache = DbFilmCache()
    slug = _films()[0].letterboxd_slug
    assert cache.by_slug(slug).tmdb_id == 1580542
    assert cache.by_slug("yok") is None


def _seed_dead_film(tmdb_id=777, tmdb_type="movie", year=2025):
    with session_scope() as s:
        s.add(Film(letterboxd_slug="olu-id", title="Olu Id", year=year, tmdb_id=tmdb_id,
                   tmdb_type=tmdb_type, tmdb_match="letterboxd"))  # fmt: skip
    return ["olu-id"]


def test_tmdb_404_falls_back_to_title_year_search(database):
    slugs = _seed_dead_film()

    def tm(request):
        import httpx

        path = request.url.path
        if path.endswith("/movie/777"):
            return httpx.Response(404, json={})  # TMDB'de olmayan id
        return tmdb_search_handler(hit_id=888)(request)

    from app.importer import enrich_tmdb

    assert enrich_tmdb(tmdb_client(tm), slugs, lambda *_: None, 0, 1) == 1
    f = _films()[0]
    assert f.tmdb_id == 888 and f.tmdb_match == "search" and f.tmdb_match_confidence >= 0.7
    assert f.tmdb_json


def test_tmdb_404_unfixable_clears_dead_id_and_keeps_candidate(database):
    import httpx

    from app.importer import enrich_tmdb

    slugs = _seed_dead_film()

    def tm(request):
        if request.url.path.endswith("/movie/777"):
            return httpx.Response(404, json={})
        return tmdb_search_handler(year_offset=5, hit_id=999)(request)  # güven 0.5

    assert enrich_tmdb(tmdb_client(tm), slugs, lambda *_: None, 0, 1) == 0
    f = _films()[0]
    assert f.tmdb_id is None and f.tmdb_json is None
    assert (f.tmdb_candidate_id, f.tmdb_candidate_score) == (999, 0.5)


def test_tv_type_uses_tv_endpoint(database):
    from app.importer import enrich_tmdb

    calls: list[str] = []
    slugs = _seed_dead_film(tmdb_id=5, tmdb_type="tv")
    assert enrich_tmdb(tmdb_client(tmdb_search_handler(calls)), slugs, lambda *_: None, 0, 1) == 1
    assert any("/tv/5" in c for c in calls) and not any("/movie/5" in c for c in calls)
