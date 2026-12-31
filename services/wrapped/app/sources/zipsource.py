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
import time
import zipfile
import zlib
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
from app.matching import search_match
from app.tmdb import TmdbClient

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
# Arka planda eşleştirilecek en çok film (diğer yıllar + watchlist); fazlası boxd-<kod> anahtarıyla,
# TMDB eşleşmesiz kalır (ratings/likes'ta olup diary/watchlist'te olmayanlar zaten eşleşmez).
ARKA_PLAN_MAX_FILM = 2000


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
            try:
                with zf.open(info) as fh:
                    raw = fh.read(PER_FILE_MAX + 1)
            except (zipfile.BadZipFile, zlib.error, EOFError, RuntimeError) as exc:
                # yarım inmiş / bozuk / şifreli arşiv (NotImplementedError da RuntimeError'dır)
                raise ImportError_("zip_invalid", "unreadable entry") from exc
            total += len(raw)
            if len(raw) > PER_FILE_MAX or total > max_uncompressed:
                raise ImportError_("zip_too_large", "uncompressed too large")
            text = raw.decode("utf-8-sig", errors="replace")
            reader = csv.DictReader(io.StringIO(text))
            rows = []
            for row in reader:
                # başlıktan fazla sütun: DictReader hepsini None anahtarında liste verir; atılır
                rows.append(
                    {k.strip().lower(): (v or "").strip() for k, v in row.items() if k is not None}
                )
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
    """ZIP kaynağı. İki aşamalı: `fetch` (öncelikli yıl) + `background_refs` (arka plan).

    Varsayılan modda Letterboxd'a HİÇ istek atılmaz (`client` kullanılmaz, None olabilir):
    kimlik sırası cache (boxd.it URI, sonra başlık+yıl) -> TMDB araması. `fetch` tüm CSV'leri okur,
    cache çözümünü TÜM filmler için yapar (yerel, hızlı; slug'lar bu aşamada kesinleşir), ama TMDB
    aramasını yalnızca ÖNCELİKLİ yılın (focus: istenen yıl, yoksa diary'deki en son yıl) filmleri
    için yapar. Kalanlar (diğer yıllar, watchlist) `background_refs` ile arka plana bırakılır.
    `letterboxd_resolve=True`: eski davranış (boxd.it + film sayfası), arka plan yok.
    """

    kind = "zip"

    def __init__(
        self,
        data: bytes,
        client: LetterboxdClient | None,
        cache: FilmCache,
        tmdb: TmdbClient,
        *,
        max_files: int,
        max_uncompressed: int,
        resolve_years: set[int],
        letterboxd_resolve: bool = False,
        focus_year: int | None = None,
        concurrency: int = 1,
    ) -> None:
        self._data = data
        self._client = client
        self._cache = cache
        self._tmdb = tmdb
        self._max_files = max_files
        self._max_unc = max_uncompressed
        self._resolve_years = resolve_years
        self._letterboxd_resolve = letterboxd_resolve
        self._focus_request = focus_year
        self._concurrency = concurrency
        self._boxd_blocked = False
        self.stats: dict[str, int] = {}
        self.timings: dict[str, float] = {}  # aşama -> saniye (yalnızca log/ölçüm)
        self.ready_year: int | None = None
        self._background: list[FilmRef] = []

    # --- sonuç ---
    @property
    def background_refs(self) -> list[FilmRef]:
        """Arka planda zenginleştirilecek filmler (öncelik sırasıyla, slug başına bir)."""
        return list(self._background)

    @staticmethod
    def focus_slugs(result: SourceResult, year: int) -> list[str]:
        return sorted({d.film.slug for d in result.diary if d.watched_date.year == year})

    def fetch(self, progress: ProgressFn) -> SourceResult:
        t0 = time.monotonic()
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
        # Yalnızca "yorum var mı" bilgisi: yorum METNİ okunmaz, saklanmaz (gizlilik).
        reviews: set[tuple[str, dt.date | None]] = {
            (r.get("letterboxd uri", ""), _date(r.get("watched date", "")))
            for r in files.get("reviews.csv", [])
        }

        result = SourceResult(username=username.lower(), kind="zip", years=[])
        for r in files["diary.csv"]:
            film = ref_for(r)
            watched = _date(r.get("watched date", "")) or _date(r.get("date", ""))
            if film is None or watched is None:
                continue
            has_review = (film.uri or "", watched) in reviews
            result.diary.append(
                DiaryRecord(
                    film=film,
                    watched_date=watched,
                    logged_date=_date(r.get("date", "")),
                    rating=_rating(r.get("rating", "")),
                    rewatch=r.get("rewatch", "").lower() == "yes",
                    liked=(film.uri in likes_uris) if have_likes else None,
                    has_review=has_review,
                    tags=[t.strip() for t in r.get("tags", "").split(",") if t.strip()],
                )
            )
        if not result.diary:
            # filmlerini işaretlemiş ama tarihli günlük kaydı girmemiş kullanıcı: hikâye kurulamaz
            raise ImportError_("diary_empty", "no dated diary entries")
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
        self.timings["parse"] = time.monotonic() - t0

        # öncelikli yıl: istenen yıl diary'de varsa o, yoksa en son yıl
        self.ready_year = (
            self._focus_request if self._focus_request in result.years else result.years[-1]
        )
        if self._letterboxd_resolve:
            self._resolve_legacy(result, progress)
        else:
            self._resolve(result, progress)
        return result

    # --- varsayılan: Letterboxd'sız ---
    def _resolve(self, result: SourceResult, progress: ProgressFn) -> None:
        """cache (tüm diary + watchlist) -> öncelikli yılın TMDB araması; kalanı arka plana."""
        t0 = time.monotonic()
        focus = self.ready_year or 0
        diary: dict[str, FilmRef] = {d.film.uri: d.film for d in result.diary if d.film.uri}
        focus_uris = {
            d.film.uri for d in result.diary if d.film.uri and d.watched_date.year == focus
        }
        st = self.stats
        st.update(diary_films=len(diary), uri_cache=0, title_year_cache=0, boxd=0, tmdb_search=0)
        # Öncelikli yılda izlenen film focus sayılır; arka plan sırası: diary'nin diğer filmleri
        # (en son izleneni önce), sonra watchlist.
        latest: dict[str, dt.date] = {}
        for d in result.diary:
            if d.film.uri and d.film.uri not in focus_uris:
                latest[d.film.uri] = max(latest.get(d.film.uri, d.watched_date), d.watched_date)
        others = [diary[u] for u in sorted(latest, key=lambda u: (-latest[u].toordinal(), u))]
        wl: dict[str, FilmRef] = {}
        for w in result.watchlist:
            if w.film.uri and w.film.uri not in diary:
                wl.setdefault(w.film.uri, w.film)

        everything = [diary[u] for u in focus_uris] + others + list(wl.values())
        progress(5, "zip_match", 0, len(everything))
        for i, ref in enumerate(everything, 1):
            cached = self._cache.by_uri(ref.uri or "")
            if cached:
                st["uri_cache"] += 1
            else:
                cached = self._cache.by_title_year(ref.title, ref.year)
                if cached:
                    st["title_year_cache"] += 1
            if cached:
                ref.slug = cached.slug
                if cached.tmdb_id:
                    ref.tmdb_id, ref.tmdb_type = cached.tmdb_id, cached.tmdb_type
                    ref.tmdb_match = cached.tmdb_match
                    ref.tmdb_match_confidence = cached.tmdb_match_confidence
            if i % 200 == 0:
                progress(5 + 3 * i // len(everything), "zip_match", i, len(everything))
        self.timings["cache_match"] = time.monotonic() - t0

        t0 = time.monotonic()
        todo = [diary[u] for u in focus_uris if not diary[u].tmdb_id]
        st["tmdb_search"] = search_match(
            todo,
            self._tmdb,
            self._concurrency,
            lambda i, n: progress(8 + 27 * i // max(n, 1), "zip_search", i, n),
        )
        self.timings["tmdb_search"] = time.monotonic() - t0

        # arka plan: slug başına bir (aynı slug'a düşen farklı URI'ler tek kez)
        seen = {diary[u].slug for u in focus_uris}
        for ref in others + list(wl.values()):
            if ref.slug not in seen:
                seen.add(ref.slug)
                self._background.append(ref)
        del self._background[ARKA_PLAN_MAX_FILM:]
        st["background_films"] = len(self._background)
        self._unresolved_stats(result, diary)

    def _unresolved_stats(self, result: SourceResult, diary: dict[str, FilmRef]) -> None:
        st = self.stats
        everything = (
            [x.film for x in result.ratings]
            + [x.film for x in result.watchlist]
            + [x.film for x in result.likes]
        )
        st["unresolved_diary"] = sum(1 for r in diary.values() if r.slug.startswith("boxd-"))
        st["unresolved_all"] = len(
            {r.uri for r in [*diary.values(), *everything] if r.slug.startswith("boxd-")}
        )
        logger.info(
            "zip film eşleştirme",
            extra={"stats": st, "timings": {k: round(v, 2) for k, v in self.timings.items()}},
        )

    # --- eski davranış (ZIP_LETTERBOXD_RESOLVE=true) ---
    def _resolve_legacy(self, result: SourceResult, progress: ProgressFn) -> None:
        """Diary filmleri için kimlik çözümü, sırayla:

        (0) films cache'inde aynı boxd.it URI'si, (a) cache'te başlık+yıl, (b) boxd.it yönlendirmesi
        (yalnızca `resolve_years` yıllarındaki izlemeler), (c) hâlâ çözülmeyenler için TMDB araması
        (başlık+yıl; güven kaydedilir). Çözülemeyen film `boxd-<kod>` anahtarıyla kalır.
        Aynı URI tek FilmRef nesnesini paylaşır; ratings/watchlist/likes da bundan yararlanır.
        Arka plan işi yoktur: her şey bu çağrıda biter.
        """
        if self._client is None:
            raise ImportError_("internal_error", "letterboxd_resolve needs a client")
        client = self._client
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
            st["tmdb_search"] += search_match(
                remaining,
                self._tmdb,
                self._concurrency,
                lambda i, n: progress(25 + 10 * i // max(n, 1), "zip_search", i, n),
            )
        # slug'ı çözülenlerin TMDB id'si film sayfasından (yalnızca cache'te yoksa). Bütçe doluysa
        # ya da devre kesici açıksa Letterboxd'a gidilmez; kalanlar TMDB aramasına düşer.
        resolved = [r for r in diary.values() if not r.slug.startswith("boxd-")]
        try:
            fetch_film_pages(client, resolved, self._cache, progress, 35, 80)
        except ImportError_ as exc:
            if exc.code not in ("letterboxd_blocked", "letterboxd_deferred"):
                raise
            logger.warning("film sayfaları atlandı", extra={"code": exc.code})
        if self._tmdb.enabled:
            st["tmdb_search"] += search_match(
                [r for r in resolved if not r.tmdb_id],
                self._tmdb,
                self._concurrency,
            )
        self._unresolved_stats(result, diary)

    def _boxd_slug(self, uri: str) -> str | None:
        """boxd.it/<kod> yönlendirmesi (tek istek, hedef sayfa çekilmez). Engellenirse bırakılır."""
        assert self._client is not None  # noqa: S101 (yalnızca letterboxd_resolve modunda)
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
