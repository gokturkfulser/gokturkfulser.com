"""ZipSource: Letterboxd export ZIP'i. Dosya diske/DB'ye yazılmaz; yalnızca normalize veri.

Okunan dosyalar (yalnızca bunlar): diary.csv, ratings.csv, reviews.csv, watched.csv, watchlist.csv,
likes/films.csv, profile.csv. Kolon adları Letterboxd'un belgelenmiş export biçimine göredir ve
başlık satırından (büyük/küçük harf duyarsız) okunur; gerçek örnek ZIP ile DOĞRULANMADI.
"""

from __future__ import annotations

import csv
import datetime as dt
import io
import logging
import zipfile
from urllib.parse import urlparse

from app.domain import (
    DiaryRecord,
    FilmCache,
    FilmRef,
    ImportError_,
    LikeRecord,
    ProgressFn,
    RatingRecord,
    SourceResult,
    WatchlistRecord,
)
from app.letterboxd import LetterboxdClient, fetch_film_pages
from app.tmdb import MIN_SEARCH_CONFIDENCE, TmdbClient

logger = logging.getLogger(__name__)

EXPECTED = {
    "diary.csv",
    "ratings.csv",
    "reviews.csv",
    "watched.csv",
    "watchlist.csv",
    "likes/films.csv",
    "profile.csv",
}
PER_FILE_MAX = 50 * 1024 * 1024


def read_zip(
    data: bytes, *, max_files: int, max_uncompressed: int
) -> dict[str, list[dict[str, str]]]:
    """Beklenen CSV'leri {ad: satırlar} olarak okur. Zip bomb ve bozuk dosyada ImportError_."""
    try:
        zf = zipfile.ZipFile(io.BytesIO(data))
    except zipfile.BadZipFile as exc:
        raise ImportError_("zip_invalid", "bad zip") from exc
    with zf:
        infos = zf.infolist()
        if len(infos) > max_files:
            raise ImportError_("zip_too_large", f"too many files ({len(infos)})")
        if sum(i.file_size for i in infos) > max_uncompressed:
            raise ImportError_("zip_too_large", "uncompressed too large")
        out: dict[str, list[dict[str, str]]] = {}
        total = 0
        for info in infos:
            name = info.filename.replace("\\", "/").lstrip("/").lower()
            if info.is_dir() or name not in EXPECTED:
                continue
            # başlıktaki boyuta güvenme: gerçekten okunan baytı da sınırla
            with zf.open(info) as fh:
                raw = fh.read(PER_FILE_MAX + 1)
            total += len(raw)
            if len(raw) > PER_FILE_MAX or total > max_uncompressed:
                raise ImportError_("zip_too_large", "uncompressed too large")
            text = raw.decode("utf-8-sig", errors="replace")
            reader = csv.DictReader(io.StringIO(text))
            rows = []
            for row in reader:
                rows.append({(k or "").strip().lower(): (v or "").strip() for k, v in row.items()})
            out[name] = rows
    return out


def _date(value: str) -> dt.date | None:
    try:
        return dt.date.fromisoformat(value[:10]) if value else None
    except ValueError:
        return None


def _rating(value: str) -> float | None:
    try:
        r = float(value)
    except ValueError:
        return None
    return r if 0.5 <= r <= 5 else None


def _year(value: str) -> int | None:
    return int(value) if value.isdigit() else None


def _code(uri: str) -> str:
    return urlparse(uri).path.strip("/") or uri


class ZipSource:
    kind = "zip"

    def __init__(
        self,
        data: bytes,
        client: LetterboxdClient,
        cache: FilmCache,
        tmdb: TmdbClient,
        *,
        max_files: int,
        max_uncompressed: int,
        resolve_years: set[int],
    ) -> None:
        self._data = data
        self._client = client
        self._cache = cache
        self._tmdb = tmdb
        self._max_files = max_files
        self._max_unc = max_uncompressed
        self._resolve_years = resolve_years
        self._boxd_blocked = False
        self.stats: dict[str, int] = {}

    def fetch(self, progress: ProgressFn) -> SourceResult:
        progress(2, "zip_reading")
        files = read_zip(self._data, max_files=self._max_files, max_uncompressed=self._max_unc)
        profile = files.get("profile.csv") or []
        username = (profile[0].get("username") if profile else "") or ""
        if not username:
            raise ImportError_("zip_invalid", "no username in profile.csv")
        if "diary.csv" not in files:
            raise ImportError_("zip_invalid", "no diary.csv")

        refs: dict[str, FilmRef] = {}

        def ref_for(row: dict[str, str]) -> FilmRef | None:
            uri = row.get("letterboxd uri", "")
            if not uri:
                return None
            if uri not in refs:
                refs[uri] = FilmRef(
                    slug=f"boxd-{_code(uri)}",
                    title=row.get("name", ""),
                    year=_year(row.get("year", "")),
                    uri=uri,
                )
            return refs[uri]

        likes_uris = {r.get("letterboxd uri", "") for r in files.get("likes/films.csv", [])}
        have_likes = "likes/films.csv" in files
        reviews: dict[tuple[str, dt.date | None], str] = {}
        for r in files.get("reviews.csv", []):
            reviews[(r.get("letterboxd uri", ""), _date(r.get("watched date", "")))] = r.get(
                "review", ""
            )

        result = SourceResult(username=username.lower(), kind="zip", years=[])
        for r in files["diary.csv"]:
            film = ref_for(r)
            watched = _date(r.get("watched date", "")) or _date(r.get("date", ""))
            if film is None or watched is None:
                continue
            text = reviews.get((film.uri or "", watched))
            result.diary.append(
                DiaryRecord(
                    film=film,
                    watched_date=watched,
                    logged_date=_date(r.get("date", "")),
                    rating=_rating(r.get("rating", "")),
                    rewatch=r.get("rewatch", "").lower() == "yes",
                    liked=(film.uri in likes_uris) if have_likes else None,
                    has_review=text is not None,
                    review_text=text or None,
                    tags=[t.strip() for t in r.get("tags", "").split(",") if t.strip()],
                )
            )
        result.years = sorted({d.watched_date.year for d in result.diary})
        for r in files.get("ratings.csv", []):
            film, rating = ref_for(r), _rating(r.get("rating", ""))
            if film and rating:
                result.ratings.append(RatingRecord(film, rating, _date(r.get("date", ""))))
        for r in files.get("watchlist.csv", []):
            film = ref_for(r)
            if film:
                result.watchlist.append(WatchlistRecord(film, _date(r.get("date", ""))))
        for r in files.get("likes/films.csv", []):
            film = ref_for(r)
            if film:
                result.likes.append(LikeRecord(film, _date(r.get("date", ""))))
        # watched.csv okunur ama saklanmaz: diary dışı izlenenler ratings/likes ile zaten gelir.

        self._resolve(result, progress)
        return result

    def _resolve(self, result: SourceResult, progress: ProgressFn) -> None:
        """Diary filmleri için kimlik çözümü, sırayla:

        (0) films cache'inde aynı boxd.it URI'si, (a) cache'te başlık+yıl, (b) boxd.it yönlendirmesi
        (yalnızca `resolve_years` yıllarındaki izlemeler), (c) hâlâ çözülmeyenler için TMDB araması
        (başlık+yıl; güven kaydedilir). Çözülemeyen film `boxd-<kod>` anahtarıyla kalır.
        Aynı URI tek FilmRef nesnesini paylaşır; ratings/watchlist/likes da bundan yararlanır.
        """
        diary: dict[str, FilmRef] = {d.film.uri: d.film for d in result.diary if d.film.uri}
        in_years = {
            d.film.uri
            for d in result.diary
            if d.film.uri and d.watched_date.year in self._resolve_years
        }
        st = self.stats
        st.update(diary_films=len(diary), uri_cache=0, title_year_cache=0, boxd=0, tmdb_search=0)
        pending: list[FilmRef] = []
        for uri, ref in diary.items():
            cached = self._cache.by_uri(uri)
            if cached:
                st["uri_cache"] += 1
            else:
                cached = self._cache.by_title_year(ref.title, ref.year)
                if cached:
                    st["title_year_cache"] += 1
            if cached:
                ref.slug = cached.slug
            else:
                pending.append(ref)
        todo = [r for r in pending if r.uri in in_years]
        for i, ref in enumerate(todo, 1):
            progress(5 + 20 * i // max(len(todo), 1), "zip_links", i, len(todo))
            slug = None if self._boxd_blocked else self._boxd_slug(ref.uri or "")
            if slug:
                ref.slug = slug
                st["boxd"] += 1
        remaining = [r for r in pending if r.slug.startswith("boxd-")]
        if self._tmdb.enabled:
            for i, ref in enumerate(remaining, 1):
                progress(25 + 10 * i // max(len(remaining), 1), "zip_search", i, len(remaining))
                self._search(ref)
        # slug'ı çözülenlerin TMDB id'si film sayfasından (yalnızca cache'te yoksa). Bütçe doluysa
        # ya da devre kesici açıksa Letterboxd'a gidilmez; kalanlar TMDB aramasına düşer.
        resolved = [r for r in diary.values() if not r.slug.startswith("boxd-")]
        try:
            fetch_film_pages(self._client, resolved, self._cache, progress, 35, 80)
        except ImportError_ as exc:
            if exc.code not in ("letterboxd_blocked", "letterboxd_deferred"):
                raise
            logger.warning("film sayfaları atlandı", extra={"code": exc.code})
        if self._tmdb.enabled:
            for ref in resolved:
                if not ref.tmdb_id and not ref.slug.startswith("boxd-"):
                    self._search(ref)
        everything = (
            [x.film for x in result.ratings]
            + [x.film for x in result.watchlist]
            + [x.film for x in result.likes]
        )
        st["unresolved_diary"] = sum(1 for r in diary.values() if r.slug.startswith("boxd-"))
        st["unresolved_all"] = len(
            {r.uri for r in [*diary.values(), *everything] if r.slug.startswith("boxd-")}
        )
        logger.info("zip film eşleştirme", extra={"stats": st})

    def _search(self, ref: FilmRef) -> None:
        """TMDB araması; güven >= MIN_SEARCH_CONFIDENCE ise eşleşir, değilse aday saklanır."""
        found = self._tmdb.search(ref.title, ref.year)
        if found and found.score >= MIN_SEARCH_CONFIDENCE:  # düşük güven yanlış film demek
            ref.tmdb_id, ref.tmdb_type = found.id, "movie"
            ref.tmdb_match, ref.tmdb_match_confidence = "search", found.score
            self.stats["tmdb_search"] += 1
        elif found:
            ref.candidate = (found.id, found.title, found.year, found.score)

    def _boxd_slug(self, uri: str) -> str | None:
        """boxd.it/<kod> yönlendirmesi (tek istek, hedef sayfa çekilmez). Engellenirse bırakılır."""
        try:
            resp = self._client.get(uri, follow=0)
        except ImportError_ as exc:
            if exc.code in ("letterboxd_blocked", "letterboxd_deferred"):
                self._boxd_blocked = True
            logger.warning("boxd çözümü başarısız", extra={"code": exc.code})
            return None
        loc = resp.headers.get("location", "")
        parts = [p for p in urlparse(loc).path.split("/") if p]
        if "film" in parts and parts.index("film") + 1 < len(parts):
            return parts[parts.index("film") + 1]
        return None
