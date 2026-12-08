"""Normalize veriyi DB'ye yazan katman. Kaynağın scrape mi ZIP mi olduğunu bilmez (yalnızca
`SourceResult.kind` birleştirme kuralı için okunur)."""

from __future__ import annotations

import datetime as dt
import logging
from collections.abc import Callable

from sqlalchemy import delete, extract, func, or_, select
from sqlalchemy.orm import Session

from app.db import session_scope
from app.domain import CachedFilm, FilmRef, ImportError_, SourceResult
from app.models import (
    DiaryEntry,
    Film,
    Import,
    LikeItem,
    Person,
    Profile,
    RatingItem,
    Snapshot,
    WatchlistItem,
    utcnow,
)
from app.pool import pmap
from app.posters import PosterRenk, PosterStore, renk_cikar
from app.tmdb import MIN_SEARCH_CONFIDENCE, SearchHit, TmdbClient

logger = logging.getLogger(__name__)


class DbFilmCache:
    """films tablosundan kısa oturumlarla salt okunur arama (FilmCache)."""

    def by_slug(self, slug: str) -> CachedFilm | None:
        with session_scope() as s:
            return _cached(s.get(Film, slug))

    def by_uri(self, uri: str) -> CachedFilm | None:
        with session_scope() as s:
            film = s.scalar(select(Film).where(Film.letterboxd_uri == uri).limit(1))
            return _cached(film)

    def by_title_year(self, title: str, year: int | None) -> CachedFilm | None:
        """Başlık+yıl ile cache araması (büyük/küçük harf duyarsız). Yalnızca tek ve gerçek
        (boxd- olmayan) bir eşleşme varsa döner; belirsizse None."""
        if not title or year is None:
            return None
        with session_scope() as s:
            found = list(
                s.scalars(
                    select(Film)
                    .where(
                        or_(Film.title == title, func.lower(Film.title) == title.lower()),
                        Film.year == year,
                        ~Film.letterboxd_slug.startswith("boxd-"),
                    )
                    .limit(2)
                )
            )
        return _cached(found[0]) if len(found) == 1 else None


def _cached(f: Film | None) -> CachedFilm | None:
    if f is None:
        return None
    return CachedFilm(
        f.letterboxd_slug,
        f.tmdb_id,
        f.tmdb_type,
        f.tmdb_match,
        f.tmdb_match_confidence,
        f.page_fetched_at is not None,
    )


def get_or_create_profile(session: Session, username: str) -> Profile:
    username = username.lower()
    profile = session.scalar(select(Profile).where(Profile.username == username))
    if profile is None:
        profile = Profile(username=username)
        session.add(profile)
        session.flush()
    return profile


def _upsert_films(session: Session, refs: list[FilmRef]) -> None:
    unique: dict[str, FilmRef] = {}
    for r in refs:
        unique.setdefault(r.slug, r)
    existing = (
        {
            f.letterboxd_slug: f
            for f in session.scalars(select(Film).where(Film.letterboxd_slug.in_(list(unique))))
        }
        if unique
        else {}
    )
    for slug, r in unique.items():
        film = existing.get(slug)
        if film is None:
            film = Film(letterboxd_slug=slug, title=r.title, year=r.year)
            session.add(film)
        film.title = r.title or film.title
        film.year = r.year or film.year
        film.letterboxd_uri = r.uri or film.letterboxd_uri
        # TMDB kimliği yalnızca yeni bilgi varsa üzerine yazılır (cache korunur)
        if r.tmdb_id and r.tmdb_id != film.tmdb_id:
            film.tmdb_id, film.tmdb_type = r.tmdb_id, r.tmdb_type
            film.tmdb_match, film.tmdb_match_confidence = r.tmdb_match, r.tmdb_match_confidence
            film.tmdb_json, film.tmdb_fetched_at = None, None
            _poster_sifirla(film)
        if r.tmdb_id:
            film.tmdb_candidate_id = film.tmdb_candidate_title = None
            film.tmdb_candidate_year = film.tmdb_candidate_score = None
        elif r.candidate and film.tmdb_id is None:
            (
                film.tmdb_candidate_id,
                film.tmdb_candidate_title,
                film.tmdb_candidate_year,
                film.tmdb_candidate_score,
            ) = r.candidate
        if r.page_fetched and film.page_fetched_at is None:
            film.page_fetched_at = utcnow()
    session.flush()


def _all_refs(result: SourceResult) -> list[FilmRef]:
    return (
        [d.film for d in result.diary]
        + [w.film for w in result.watchlist]
        + [r.film for r in result.ratings]
        + [x.film for x in result.likes]
    )


def write_scrape(session: Session, import_id: str, result: SourceResult) -> Profile:
    """Scrape verisi: herkese açık, kullanıcı adıyla anahtarlı. Aynı profil+yıl yeniden alınırsa
    eski scrape satırları silinip yenisi tek transaction'da yazılır (idempotent).
    ZIP ile ilişkisi yoktur."""
    profile = get_or_create_profile(session, result.username)
    _upsert_films(session, _all_refs(result))
    year = result.years[0]
    session.execute(
        delete(DiaryEntry).where(
            DiaryEntry.profile_id == profile.id,
            extract("year", DiaryEntry.watched_date) == year,
        )
    )
    _insert_diary(session, dict(profile_id=profile.id), import_id, "scrape", result)
    # Watchlist scrape'ten alınmaz (yalnızca ZIP); profile bağlı eski satırlara dokunulmaz.
    session.flush()
    return profile


def write_snapshot(
    session: Session, snapshot_id: str, import_id: str, result: SourceResult
) -> None:
    """ZIP verisi: kullanıcı adından bağımsız snapshot'a yazılır (hiçbir profile dokunmaz)."""
    snap = session.get(Snapshot, snapshot_id)
    if snap is None:
        raise ImportError_("snapshot_deleted")
    snap.display_username = result.username
    _upsert_films(session, _all_refs(result))
    owner = dict(snapshot_id=snapshot_id)
    _insert_diary(session, owner, import_id, "zip", result)
    _insert_watchlist(session, owner, "zip", result)
    seen: set[str] = set()
    for r in result.ratings:
        if r.film.slug not in seen:
            seen.add(r.film.slug)
            session.add(
                RatingItem(
                    **owner,
                    film_slug=r.film.slug,
                    rating=r.rating,
                    rated_date=r.rated_date,
                    source="zip",
                )
            )
    seen = set()
    for x in result.likes:
        if x.film.slug not in seen:
            seen.add(x.film.slug)
            session.add(
                LikeItem(**owner, film_slug=x.film.slug, liked_date=x.liked_date, source="zip")
            )
    session.flush()


def delete_snapshot(session: Session, snapshot_id: str) -> None:
    for model in (DiaryEntry, WatchlistItem, RatingItem, LikeItem, Import):
        session.execute(delete(model).where(model.snapshot_id == snapshot_id))
    session.execute(delete(Snapshot).where(Snapshot.id == snapshot_id))


def _insert_diary(
    session: Session, owner: dict, import_id: str, source: str, result: SourceResult
) -> None:
    for d in result.diary:
        session.add(
            DiaryEntry(
                **owner,
                film_slug=d.film.slug,
                watched_date=d.watched_date,
                logged_date=d.logged_date,
                rating=d.rating,
                rewatch=d.rewatch,
                liked=d.liked,
                has_review=d.has_review,
                review_text=d.review_text,
                tags=d.tags,
                source=source,
                import_id=import_id,
            )
        )


def _insert_watchlist(session: Session, owner: dict, source: str, result: SourceResult) -> None:
    seen: set[str] = set()
    for w in result.watchlist:
        if w.film.slug in seen:
            continue
        seen.add(w.film.slug)
        session.add(
            WatchlistItem(**owner, film_slug=w.film.slug, added_date=w.added_date, source=source)
        )


def store_matches(refs: list[FilmRef]) -> None:
    """Sonradan (arka plan) bulunan TMDB eşleşmelerini ve adayları films tablosuna yazar."""
    if not refs:
        return
    with session_scope() as s:
        _upsert_films(s, refs)


_YAZMA_PARTISI = 25  # havuz sonuçları bu kadarlık gruplar halinde tek transaction'da yazılır


class _Sonuc:
    """enrich_tmdb havuz çıktısı (iş parçacığında üretilir, ana iş parçacığında DB'ye yazılır)."""

    __slots__ = ("candidate", "data", "dead", "kind", "match", "tid")

    def __init__(self, data, tid, kind, match, candidate, dead):  # noqa: ANN001
        self.data, self.tid, self.kind = data, tid, kind
        self.match, self.candidate, self.dead = match, candidate, dead


def _enrich_one(tmdb: TmdbClient, row: tuple) -> _Sonuc | None:
    slug, tid, kind, title, year = row
    match: tuple[str, float] | None = None
    candidate: SearchHit | None = None
    dead = False
    try:
        data = tmdb.details(tid, kind)
        if data is None:
            dead = True
            found = tmdb.search(title, year)
            if found and found.score >= MIN_SEARCH_CONFIDENCE:
                data = tmdb.movie(found.id)
                if data is not None:
                    tid, kind, match, dead = found.id, "movie", ("search", found.score), False
            if data is None:
                candidate = found
    except Exception:
        logger.exception("tmdb hatası", extra={"tmdb_id": tid})
        return None
    return _Sonuc(data, tid, kind, match, candidate, dead)


def kisileri_yaz(s: Session, data: dict | None) -> int:
    """tmdb_json'daki director_people/cast_people'ı `people` tablosuna işler (varsa profile_path
    güncellenir, boş gelen mevcut portre yolunu silmez). Dönen: işlenen kişi sayısı."""
    n = 0
    now = utcnow()
    for k in (data or {}).get("director_people") or [], (data or {}).get("cast_people") or []:
        for p in k:
            pid = p.get("id")
            if not pid or not p.get("name"):
                continue
            row = s.get(Person, pid)
            if row is None:
                s.add(
                    Person(
                        tmdb_person_id=pid,
                        name=p["name"],
                        profile_path=p.get("profile_path"),
                        updated_at=now,
                    )
                )
            else:
                row.name = p["name"]
                if p.get("profile_path"):
                    row.profile_path = p["profile_path"]
                row.updated_at = now
            s.flush()
            n += 1
    return n


def _enrich_yaz(batch: list[tuple[str, _Sonuc]]) -> int:
    done = 0
    with session_scope() as s:
        for slug, r in batch:
            film = s.get(Film, slug)
            if film is None:
                continue
            if r.data is not None:
                film.tmdb_json, film.tmdb_fetched_at = r.data, utcnow()
                kisileri_yaz(s, r.data)
                if r.match:
                    film.tmdb_id, film.tmdb_type = r.tid, r.kind
                    film.tmdb_match, film.tmdb_match_confidence = r.match
                    film.tmdb_candidate_id = film.tmdb_candidate_title = None
                    film.tmdb_candidate_year = film.tmdb_candidate_score = None
                done += 1
            elif r.dead:
                # TMDB'de karşılığı olmayan id: eşleşmemiş say, aday (varsa) incelenebilsin
                film.tmdb_id = film.tmdb_type = film.tmdb_match = None
                film.tmdb_match_confidence = None
                if r.candidate:
                    film.tmdb_candidate_id, film.tmdb_candidate_title = (
                        r.candidate.id,
                        r.candidate.title,
                    )
                    film.tmdb_candidate_year, film.tmdb_candidate_score = (
                        r.candidate.year,
                        r.candidate.score,
                    )
    return done


def enrich_tmdb(
    tmdb: TmdbClient,
    slugs: list[str],
    progress: Callable[..., None],
    lo: int,
    hi: int,
    *,
    workers: int = 1,
    should_stop: Callable[[], bool] | None = None,
) -> int:
    """tmdb_id olan, tmdb_json'u olmayan filmleri zenginleştirir (tür 'tv' ise /tv/{id}).

    İstekler `workers` iş parçacıklı havuzda; sonuçlar ana iş parçacığında gruplar halinde yazılır.
    Kimlik 404 ise (TMDB'de olmayan kayıt) başlık+yıl aramasına düşer; güven >= 0.7 ise id
    değiştirilir (`tmdb_match='search'`). Olmazsa ölü id temizlenir (film unmatched olur) ve
    en iyi aday + puan saklanır. Dönen: başarılı sayı."""
    if not tmdb.enabled:
        progress(hi, "tmdb_skipped")
        return 0
    with session_scope() as s:
        todo = [
            (f.letterboxd_slug, f.tmdb_id, f.tmdb_type, f.title, f.year)
            for f in s.scalars(
                select(Film).where(
                    Film.letterboxd_slug.in_(slugs),
                    Film.tmdb_id.is_not(None),
                    Film.tmdb_json.is_(None),
                )
            )
        ]
    done = 0
    batch: list[tuple[str, _Sonuc]] = []
    for i, (row, out) in enumerate(
        pmap(lambda r: _enrich_one(tmdb, r), todo, workers, should_stop=should_stop), 1
    ):
        progress(lo + (hi - lo) * i // max(len(todo), 1), "tmdb_enrich", i, len(todo))
        if out is None:
            continue
        batch.append((row[0], out))
        if len(batch) >= _YAZMA_PARTISI:
            done += _enrich_yaz(batch)
            batch = []
    return done + _enrich_yaz(batch)


def _poster_sifirla(film: Film) -> None:
    film.poster_dominant = film.poster_palette = None
    film.poster_hue = film.poster_lightness = film.poster_saturation = None
    film.poster_gray = film.poster_colors_at = None


def _renk_one(store: PosterStore, row: tuple) -> tuple[str, PosterRenk] | None:
    slug, tid, path = row
    try:
        file = store.al("w185", tid, path)
        if file is None:
            return None
        return slug, renk_cikar(file.read_bytes())
    except Exception:
        logger.exception("poster rengi hatası", extra={"tmdb_id": tid})
        return None


def _renk_yaz(batch: list[tuple[str, PosterRenk]]) -> int:
    done = 0
    with session_scope() as s:
        for slug, renk in batch:
            film = s.get(Film, slug)
            if film is None:
                continue
            film.poster_dominant = renk.dominant
            film.poster_palette = renk.palette
            film.poster_hue = renk.hue
            film.poster_lightness = renk.lightness
            film.poster_saturation = renk.saturation
            film.poster_gray = renk.gray
            film.poster_colors_at = utcnow()
            done += 1
    return done


def poster_colors(
    store: PosterStore,
    slugs: list[str],
    progress: Callable[..., None],
    lo: int,
    hi: int,
    *,
    workers: int = 1,
    should_stop: Callable[[], bool] | None = None,
) -> int:
    """Posteri bilinen, rengi henüz çıkarılmamış filmler için w185 posteri indirip (disk cache)
    baskın renk + palet yazar. İndirme ve renk analizi `workers` iş parçacıklı havuzda, DB yazımı
    ana iş parçacığında gruplar halinde. Film başına bir kez (ortak cache); poster indirilemezse
    film sonraki importta yeniden denenir. Dönen: renk yazılan film sayısı."""
    with session_scope() as s:
        todo = [
            (f.letterboxd_slug, f.tmdb_id, (f.tmdb_json or {}).get("poster_path"))
            for f in s.scalars(
                select(Film).where(
                    Film.letterboxd_slug.in_(slugs),
                    Film.tmdb_id.is_not(None),
                    Film.tmdb_json.is_not(None),
                    Film.poster_colors_at.is_(None),
                )
            )
        ]
    todo = [t for t in todo if t[2]]
    done = 0
    batch: list[tuple[str, PosterRenk]] = []
    for i, (_row, out) in enumerate(
        pmap(lambda r: _renk_one(store, r), todo, workers, should_stop=should_stop), 1
    ):
        progress(lo + (hi - lo) * i // max(len(todo), 1), "poster_colors", i, len(todo))
        if out is None:
            continue
        batch.append(out)
        if len(batch) >= _YAZMA_PARTISI:
            done += _renk_yaz(batch)
            batch = []
    return done + _renk_yaz(batch)


def _tmdb_sil(film: Film) -> None:
    """TMDB'den gelen her şeyi temizler (film kaydı ve tmdb_id/tür/eşleşme kalır: kimlik bizim
    eşleşmemizdir; veri bir sonraki importta yeniden çekilir)."""
    film.tmdb_json = film.tmdb_fetched_at = None
    film.tmdb_candidate_id = film.tmdb_candidate_title = None
    film.tmdb_candidate_year = film.tmdb_candidate_score = None
    _poster_sifirla(film)


def refresh_stale_tmdb(
    tmdb: TmdbClient,
    *,
    refresh_days: float,
    delete_days: float,
    limit: int,
    should_stop: Callable[[], bool] = lambda: False,
    now: dt.datetime | None = None,
) -> dict[str, int]:
    """TMDB şartı: veri en çok 6 ay cache'lenir. `tmdb_fetched_at` refresh_days'ten eskiyse
    yenilenir (poster yolu değişirse renkler sıfırlanır, poster yeniden çıkarılır). Yenileme
    başarısızsa (hata, 404, anahtar yok) ve veri delete_days'ten eskiyse (ya da tarihi yoksa)
    TMDB alanları silinir. Eskiden yeniye gider, `limit` film; `should_stop` (örn. bekleyen import)
    gerçekse bırakır. Dönen: {refreshed, deleted, failed}."""
    now = now or utcnow()
    refresh_cut = now - dt.timedelta(days=refresh_days)
    delete_cut = now - dt.timedelta(days=delete_days)
    out = {"refreshed": 0, "deleted": 0, "failed": 0}
    with session_scope() as s:
        todo = [
            (f.letterboxd_slug, f.tmdb_id, f.tmdb_type, f.tmdb_fetched_at)
            for f in s.scalars(
                select(Film)
                .where(
                    Film.tmdb_json.is_not(None),
                    or_(Film.tmdb_fetched_at.is_(None), Film.tmdb_fetched_at < refresh_cut),
                )
                .order_by(Film.tmdb_fetched_at)
                .limit(limit)
            )
        ]
    for slug, tid, kind, fetched in todo:
        if should_stop():
            break
        data = None
        if tmdb.enabled and tid is not None:
            try:
                data = tmdb.details(tid, kind)
            except Exception:
                logger.exception("tmdb yenileme hatası", extra={"tmdb_id": tid})
        with session_scope() as s:
            film = s.get(Film, slug)
            if film is None:
                continue
            if data is not None:
                if (film.tmdb_json or {}).get("poster_path") != data.get("poster_path"):
                    _poster_sifirla(film)
                film.tmdb_json, film.tmdb_fetched_at = data, now
                kisileri_yaz(s, data)
                out["refreshed"] += 1
            else:
                out["failed"] += 1
                if fetched is None or fetched < delete_cut:
                    _tmdb_sil(film)
                    out["deleted"] += 1
    # TMDB 6 ay kuralı: yenilenmeyen (hiçbir filmden güncellenmeyen) kişi kayıtları da silinir
    with session_scope() as s:
        s.execute(delete(Person).where(Person.updated_at < delete_cut))
    return out


def _kisi_eksik_filmler(limit: int | None) -> list[tuple[str, int, str | None]]:
    with session_scope() as s:
        q = (
            select(Film.letterboxd_slug, Film.tmdb_id, Film.tmdb_type)
            .where(
                Film.tmdb_id.is_not(None),
                Film.tmdb_json.is_not(None),
                func.json_extract(Film.tmdb_json, "$.cast_people").is_(None),
            )
            .order_by(Film.letterboxd_slug)
        )
        if limit:
            q = q.limit(limit)
        return [(r[0], r[1], r[2]) for r in s.execute(q)]


def people_backfill_ozeti() -> dict[str, int]:
    """Doluluk: kişi verisi eksik/dolu film sayısı, people satırı, portresi bilinen kişi."""
    with session_scope() as s:
        zengin = s.scalar(select(func.count()).select_from(Film).where(Film.tmdb_json.is_not(None)))
        eksik = s.scalar(
            select(func.count())
            .select_from(Film)
            .where(
                Film.tmdb_json.is_not(None),
                func.json_extract(Film.tmdb_json, "$.cast_people").is_(None),
            )
        )
        kisi = s.scalar(select(func.count()).select_from(Person))
        portre = s.scalar(
            select(func.count()).select_from(Person).where(Person.profile_path.is_not(None))
        )
    return {
        "films_enriched": zengin or 0,
        "films_missing_people": eksik or 0,
        "people": kisi or 0,
        "people_with_portrait": portre or 0,
    }


def backfill_people(
    tmdb: TmdbClient,
    *,
    limit: int | None,
    workers: int = 1,
    dry_run: bool = False,
    should_stop: Callable[[], bool] = lambda: False,
) -> dict[str, int]:
    """tmdb_json'unda `cast_people` olmayan (tmdb_id'li) filmler için TMDB'yi yeniden çeker,
    tmdb_json'u günceller (renk/poster sütunları ayrı alanlardır, korunur; poster yolu
    değişirse renkler sıfırlanır) ve `people`'ı doldurur. TMDB'de olmayan (404) kayıt boş kişi
    listeleriyle işaretlenir (her turda yeniden denenmesin); geçici hata sonraki tura kalır.
    `dry_run`: yalnızca sayar. Dönen: {todo, updated, not_found, failed}."""
    todo = _kisi_eksik_filmler(limit)
    out = {"todo": len(todo), "updated": 0, "not_found": 0, "failed": 0}
    if dry_run or not tmdb.enabled or not todo:
        return out

    def fetch(row: tuple[str, int, str | None]) -> tuple[bool, dict | None]:
        return True, tmdb.details(row[1], row[2])

    batch: list[tuple[str, dict | None]] = []

    def yaz() -> None:
        with session_scope() as s:
            for slug, data in batch:
                film = s.get(Film, slug)
                if film is None or film.tmdb_json is None:
                    continue
                if data is None:
                    film.tmdb_json = {
                        **film.tmdb_json,
                        "director_people": [],
                        "cast_people": [],
                    }
                    out["not_found"] += 1
                    continue
                if film.tmdb_json.get("poster_path") != data.get("poster_path"):
                    _poster_sifirla(film)
                film.tmdb_json, film.tmdb_fetched_at = data, utcnow()
                kisileri_yaz(s, data)
                out["updated"] += 1

    for row, res in pmap(fetch, todo, workers, should_stop=should_stop):
        if res is None:
            out["failed"] += 1
            continue
        batch.append((row[0], res[1]))
        if len(batch) >= _YAZMA_PARTISI:
            yaz()
            batch = []
    yaz()
    return out
