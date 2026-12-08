"""ScrapeSource: yalnızca /<kullanıcı>/diary/films/for/<yıl>/ sayfaları (sayfalamayla).

Film sayfası ve watchlist İSTENMEZ (Letterboxd'a yük/engel riski). Diary satırı zaten slug,
başlık (`h2.primaryname a`) ve yıl (`td.col-releaseyear`) taşır; TMDB kimliği şu sırayla bulunur:
(1) films cache'inde slug -> tmdb_id, (2) cache'te başlık+yıl, (3) TMDB araması (başlık+yıl,
kabul eşiği `MIN_SEARCH_CONFIDENCE`). Eşleşmeyen film `unmatched` kalır; en iyi aday saklanır.
Watchlist yalnızca ZIP'ten gelir (SourceResult.watchlist boş).
"""

from __future__ import annotations

import logging

from app.domain import FilmCache, FilmRef, ImportError_, ProgressFn, SourceResult
from app.letterboxd import LetterboxdClient, parse_diary_page
from app.tmdb import MIN_SEARCH_CONFIDENCE, TmdbClient

logger = logging.getLogger(__name__)

MAX_PAGES = 60  # güvenlik sınırı (diary: 50 satır/sayfa)


class ScrapeSource:
    kind = "scrape"

    def __init__(
        self,
        username: str,
        year: int,
        client: LetterboxdClient,
        cache: FilmCache,
        tmdb: TmdbClient,
    ) -> None:
        self.username = username.lower()
        self.year = year
        self._client = client
        self._cache = cache
        self._tmdb = tmdb
        self.stats: dict[str, int] = {}

    def fetch(self, progress: ProgressFn) -> SourceResult:
        result = SourceResult(username=self.username, kind="scrape", years=[self.year])
        self._diary(result, progress)
        self._match(result, progress)
        return result

    def _diary(self, result: SourceResult, progress: ProgressFn) -> None:
        for page in range(1, MAX_PAGES + 1):
            suffix = "" if page == 1 else f"page/{page}/"
            progress(min(60, 8 * page), "diary_page", page)
            resp = self._client.get(f"/{self.username}/diary/films/for/{self.year}/{suffix}")
            if resp.status_code == 404:
                if page == 1:
                    raise ImportError_("profile_not_found")
                break
            if resp.status_code != 200:
                raise ImportError_("letterboxd_unavailable", f"HTTP {resp.status_code}")
            parsed = parse_diary_page(resp.text)
            if page == 1 and not parsed.entries:
                raise ImportError_("profile_private" if parsed.private else "year_empty")
            result.diary.extend(parsed.entries)
            if not parsed.has_next:
                break

    def _match(self, result: SourceResult, progress: ProgressFn) -> None:
        """Benzersiz diary filmleri için TMDB kimliği (Letterboxd'a istek yok)."""
        unique: dict[str, FilmRef] = {}
        for d in result.diary:
            unique.setdefault(d.film.slug, d.film)
        st = self.stats
        st.update(films=len(unique), slug_cache=0, title_year_cache=0, tmdb_search=0, unmatched=0)
        st["no_year"] = sum(1 for r in unique.values() if r.year is None)
        todo: list[FilmRef] = []
        for ref in unique.values():
            cached = self._cache.by_slug(ref.slug)
            if cached and cached.tmdb_id:
                self._copy(ref, cached)
                st["slug_cache"] += 1
                continue
            cached = self._cache.by_title_year(ref.title, ref.year)
            if cached and cached.tmdb_id:
                self._copy(ref, cached)
                st["title_year_cache"] += 1
                continue
            todo.append(ref)
        for i, ref in enumerate(todo, 1):
            progress(65 + 20 * i // max(len(todo), 1), "tmdb_match", i, len(todo))
            found = self._tmdb.search(ref.title, ref.year) if self._tmdb.enabled else None
            if found and found.score >= MIN_SEARCH_CONFIDENCE:
                ref.tmdb_id, ref.tmdb_type = found.id, "movie"
                ref.tmdb_match, ref.tmdb_match_confidence = "search", found.score
                st["tmdb_search"] += 1
            else:
                if found:
                    ref.candidate = (found.id, found.title, found.year, found.score)
                st["unmatched"] += 1
        # aynı slug'lı diğer diary satırları (rewatch) aynı bilgiyi paylaşsın
        for d in result.diary:
            src = unique[d.film.slug]
            if src is not d.film:
                self._copy_ref(d.film, src)
        logger.info("scrape film eşleştirme", extra={"stats": st})

    @staticmethod
    def _copy(ref: FilmRef, cached) -> None:  # noqa: ANN001
        ref.tmdb_id, ref.tmdb_type = cached.tmdb_id, cached.tmdb_type
        ref.tmdb_match, ref.tmdb_match_confidence = cached.tmdb_match, cached.tmdb_match_confidence

    @staticmethod
    def _copy_ref(dst: FilmRef, src: FilmRef) -> None:
        dst.tmdb_id, dst.tmdb_type = src.tmdb_id, src.tmdb_type
        dst.tmdb_match, dst.tmdb_match_confidence = src.tmdb_match, src.tmdb_match_confidence
        dst.candidate = src.candidate
