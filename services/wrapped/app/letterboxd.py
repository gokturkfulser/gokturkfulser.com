"""Letterboxd HTTP istemcisi (nazik) ve HTML ayrıştırıcıları.

Seçiciler Faz 0'da gerçek sayfalardan doğrulandı (README > "Letterboxd HTML seçicileri").
Tek eşzamanlı istek, istekler arası en az `delay` sn, 429/5xx'te üstel backoff.
"""

from __future__ import annotations

import datetime as dt
import logging
import re
import time
from collections.abc import Callable
from dataclasses import dataclass

import httpx
from bs4 import BeautifulSoup, Tag

from app.domain import (
    DiaryRecord,
    FilmCache,
    FilmRef,
    ImportError_,
    RequestGate,
    WatchlistRecord,
)

logger = logging.getLogger(__name__)

_DATE_HREF = re.compile(r"/for/(\d{4})/(\d{2})/(\d{2})/")
_RATED = re.compile(r"\brated-(\d+)\b")
_NAME_YEAR = re.compile(r"^(?P<t>.*?)(?:\s+\((?P<y>\d{4})\))?$")
_TMDB_LINK = re.compile(r"themoviedb\.org/(movie|tv)/(\d+)")


class LetterboxdClient:
    """Sıralı, gecikmeli GET. 403/challenge -> letterboxd_blocked."""

    def __init__(
        self,
        base: str,
        user_agent: str,
        delay: float,
        *,
        transport: httpx.BaseTransport | None = None,
        sleep: Callable[[float], None] = time.sleep,
        max_retries: int = 3,
        gate: RequestGate | None = None,
    ) -> None:
        self._gate = gate
        self.base = base.rstrip("/")
        self.delay = delay
        self._sleep = sleep
        self._last = 0.0
        self._max_retries = max_retries
        self.request_count = 0
        self._client = httpx.Client(
            headers={"User-Agent": user_agent, "Accept-Language": "en"},
            follow_redirects=False,
            timeout=30,
            transport=transport,
        )

    def close(self) -> None:
        self._client.close()

    def _wait(self) -> None:
        gap = self.delay - (time.monotonic() - self._last)
        if gap > 0:
            self._sleep(gap)

    def get(self, url: str, *, follow: int = 3) -> httpx.Response:
        """url mutlak ya da /yol. Yönlendirmeleri elle (en çok `follow` kez) izler."""
        if url.startswith("/"):
            url = self.base + url
        for attempt in range(self._max_retries + 1):
            if self._gate:
                self._gate.before()  # bütçe doluysa / devre kesici açıksa istek ATILMAZ
            self._wait()
            try:
                resp = self._client.get(url)
            except httpx.HTTPError as exc:
                if self._gate:
                    self._gate.record()
                self._last = time.monotonic()
                if attempt == self._max_retries:
                    raise ImportError_("letterboxd_unavailable", f"Ağ hatası: {exc}") from exc
                self._sleep(2.0 * 2**attempt)
                continue
            self.request_count += 1
            if self._gate:
                self._gate.record()
            self._last = time.monotonic()
            if resp.status_code in (301, 302, 303, 307, 308) and follow > 0:
                url = str(httpx.URL(url).join(resp.headers["location"]))
                follow -= 1
                continue
            if is_blocked(resp):
                if self._gate:
                    self._gate.blocked()
                raise ImportError_("letterboxd_blocked")
            if resp.status_code == 429 or resp.status_code >= 500:
                if attempt == self._max_retries:
                    code = (
                        "letterboxd_rate_limited"
                        if resp.status_code == 429
                        else "letterboxd_unavailable"
                    )
                    raise ImportError_(code, f"HTTP {resp.status_code}")
                wait = _retry_after(resp) or 2.0 * 2**attempt
                logger.warning(
                    "letterboxd backoff", extra={"status": resp.status_code, "wait": wait}
                )
                self._sleep(wait)
                continue
            return resp
        raise ImportError_("letterboxd_unavailable")  # pragma: no cover


def _retry_after(resp: httpx.Response) -> float | None:
    value = resp.headers.get("retry-after", "")
    return min(float(value), 60.0) if value.isdigit() else None


def is_blocked(resp: httpx.Response) -> bool:
    """403 ya da Cloudflare challenge sayfası. (Normal sayfalarda da `challenge-platform` betiği
    bulunur; bu yüzden yalnızca durum kodu ve challenge başlığına bakılır.)"""
    if resp.status_code == 403:
        return True
    head = resp.text[:4000] if resp.status_code in (200, 503) else ""
    return "Just a moment..." in head or "<title>Attention Required" in head


def _soup(html: str) -> BeautifulSoup:
    return BeautifulSoup(html, "html.parser")


def _has_next(soup: BeautifulSoup) -> bool:
    return soup.select_one(".pagination a.next") is not None


def _int(text: str | None) -> int | None:
    m = re.search(r"\d{4}", text or "")
    return int(m.group()) if m else None


@dataclass(slots=True)
class DiaryPage:
    entries: list[DiaryRecord]
    has_next: bool
    private: bool = False


def parse_diary_page(html: str) -> DiaryPage:
    soup = _soup(html)
    text_head = soup.get_text(" ", strip=True)[:3000]
    entries: list[DiaryRecord] = []
    for row in soup.select("tr.diary-entry-row"):
        poster = row.select_one("[data-item-slug]")
        day = row.select_one("td.col-daydate a.daydate")
        if poster is None or day is None:
            continue
        m = _DATE_HREF.search(day.get("href", ""))
        if not m:
            continue
        title_el = row.select_one("h2.primaryname a")
        year = _int((row.select_one("td.col-releaseyear") or Tag(name="x")).get_text())
        rating_el = row.select_one("td.col-rating span.rating")
        rating = None
        if rating_el is not None:
            rm = _RATED.search(" ".join(rating_el.get("class", [])))
            rating = int(rm.group(1)) / 2 if rm else None
        entries.append(
            DiaryRecord(
                film=FilmRef(
                    slug=str(poster["data-item-slug"]),
                    title=title_el.get_text(strip=True)
                    if title_el
                    else str(poster["data-item-slug"]),
                    year=year,
                ),
                watched_date=dt.date(int(m.group(1)), int(m.group(2)), int(m.group(3))),
                rating=rating,
                rewatch=_flag_on(row.select_one("td.col-rewatch")),
                liked=None,  # anonim görünümde beğeni işareti yok
                has_review=_flag_on(row.select_one("td.col-review")),
            )
        )
    private = not entries and ("private" in text_head.lower() and "profile" in text_head.lower())
    return DiaryPage(entries, _has_next(soup), private)


def _flag_on(td: Tag | None) -> bool:
    return td is not None and "icon-status-off" not in td.get("class", [])


def parse_film_page(html: str) -> tuple[int | None, str | None]:
    """(tmdb_id, tmdb_type): <body data-tmdb-id data-tmdb-type>; yedek: themoviedb.org linki."""
    soup = _soup(html)
    body = soup.body
    if body is not None and body.get("data-tmdb-id", "").isdigit():
        return int(body["data-tmdb-id"]), (body.get("data-tmdb-type") or None)
    m = _TMDB_LINK.search(html)
    if m:
        return int(m.group(2)), m.group(1)
    return None, None


@dataclass(slots=True)
class WatchlistPage:
    items: list[WatchlistRecord]
    has_next: bool


def parse_watchlist_page(html: str) -> WatchlistPage:
    soup = _soup(html)
    items: list[WatchlistRecord] = []
    for el in soup.select("li.griditem [data-item-slug]"):
        name = str(el.get("data-item-full-display-name") or el.get("data-item-name") or "")
        m = _NAME_YEAR.match(name)
        title = (m.group("t") if m else name) or str(el["data-item-slug"])
        year = int(m.group("y")) if m and m.group("y") else None
        items.append(
            WatchlistRecord(film=FilmRef(slug=str(el["data-item-slug"]), title=title, year=year))
        )
    return WatchlistPage(items, _has_next(soup))


def fetch_film_pages(
    client: LetterboxdClient,
    refs: list[FilmRef],
    cache: FilmCache,
    progress: Callable[[int, str], None],
    lo: int,
    hi: int,
) -> None:
    """Her benzersiz film için TMDB id'yi film sayfasından alır; yalnızca cache'te tmdb_id yoksa
    (ve sayfa daha önce denenmediyse) istek atar. Sonuç FilmRef üzerine yazılır."""
    unique: dict[str, FilmRef] = {}
    for ref in refs:
        unique.setdefault(ref.slug, ref)
    todo: list[FilmRef] = []
    for ref in unique.values():
        cached = cache.by_slug(ref.slug)
        if cached and (cached.tmdb_id or cached.page_fetched):
            ref.tmdb_id, ref.tmdb_type = cached.tmdb_id, cached.tmdb_type
            ref.tmdb_match, ref.page_fetched = cached.tmdb_match, True
        else:
            todo.append(ref)
    for i, ref in enumerate(todo, 1):
        progress(lo + (hi - lo) * i // max(len(todo), 1), "film_pages", i, len(todo))
        resp = client.get(f"/film/{ref.slug}/")
        ref.page_fetched = True
        if resp.status_code == 200:
            ref.tmdb_id, ref.tmdb_type = parse_film_page(resp.text)
            if ref.tmdb_id:
                ref.tmdb_match = "letterboxd"
    # aynı slug'lı diğer referanslara kopyala
    for ref in refs:
        src = unique[ref.slug]
        if src is not ref:
            ref.tmdb_id, ref.tmdb_type = src.tmdb_id, src.tmdb_type
            ref.tmdb_match, ref.page_fetched = src.tmdb_match, src.page_fetched
