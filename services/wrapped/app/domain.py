"""Kaynaktan bağımsız normalize veri sınıfları ve kaynak arayüzü.

DB'ye yazan katman (importer.py) kaynağın scrape mi ZIP mi olduğunu bilmez; yalnızca bunları görür.
İleride bir `ApiSource` aynı `Source` protokolünü uygulayabilir.
"""

from __future__ import annotations

import datetime as dt
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Protocol

# progress(yüzde 0-100, aşama kodu, geçerli, toplam): aşama kodu makine kodudur (metin üretilmez)
ProgressFn = Callable[..., None]


class ImportError_(Exception):  # noqa: N801 (yerleşik ImportError ile karışmasın)
    """Makine kodu (`code`) taşır; `detail` yalnızca log/teşhis içindir, API'ye çıkmaz."""

    def __init__(self, code: str, detail: str = "") -> None:
        super().__init__(detail or code)
        self.code = code
        self.detail = detail or code


class RequestGate(Protocol):
    """Letterboxd isteklerinin kapısı: bütçe/devre kesici (bkz. app/budget.py)."""

    def before(self) -> None:
        """İstekten önce; izin yoksa `ImportError_` (code='letterboxd_deferred') fırlatır."""

    def record(self) -> None:
        """Atılan her HTTP isteğini sayar."""

    def blocked(self) -> None:
        """Letterboxd engel döndürdü: devre kesiciyi açar."""


@dataclass(slots=True)
class FilmRef:
    slug: str
    title: str
    year: int | None = None
    uri: str | None = None  # boxd.it kısa bağlantısı (ZIP) ya da letterboxd.com yolu
    tmdb_id: int | None = None
    tmdb_type: str | None = None
    tmdb_match: str | None = None
    tmdb_match_confidence: float | None = None
    page_fetched: bool = False  # film sayfası denendi (TMDB id çıkmasa da tekrar çekilmez)
    # eşik altı en iyi arama adayı (id, başlık, yıl, güven); eşleşme sayılmaz
    candidate: tuple[int, str, int | None, float] | None = None


@dataclass(slots=True)
class CachedFilm:
    slug: str
    tmdb_id: int | None
    tmdb_type: str | None
    tmdb_match: str | None
    tmdb_match_confidence: float | None
    page_fetched: bool


class FilmCache(Protocol):
    """films tablosundan salt okunur arama (kaynaklar DB'yi bilmez, yalnızca bunu bilir)."""

    def by_slug(self, slug: str) -> CachedFilm | None: ...

    def by_uri(self, uri: str) -> CachedFilm | None: ...

    def by_title_year(self, title: str, year: int | None) -> CachedFilm | None: ...


@dataclass(slots=True)
class DiaryRecord:
    film: FilmRef
    watched_date: dt.date
    logged_date: dt.date | None = None
    rating: float | None = None
    rewatch: bool = False
    liked: bool | None = None
    has_review: bool = False
    review_text: str | None = None
    tags: list[str] = field(default_factory=list)


@dataclass(slots=True)
class WatchlistRecord:
    film: FilmRef
    added_date: dt.date | None = None


@dataclass(slots=True)
class RatingRecord:
    film: FilmRef
    rating: float
    rated_date: dt.date | None = None


@dataclass(slots=True)
class LikeRecord:
    film: FilmRef
    liked_date: dt.date | None = None


@dataclass(slots=True)
class SourceResult:
    """Bir kaynağın normalize çıktısı. years: bu verinin kapsadığı izleme yılları."""

    username: str
    kind: str  # 'scrape' | 'zip'
    years: list[int]
    diary: list[DiaryRecord] = field(default_factory=list)
    watchlist: list[WatchlistRecord] = field(default_factory=list)
    ratings: list[RatingRecord] = field(default_factory=list)
    likes: list[LikeRecord] = field(default_factory=list)


class Source(Protocol):
    kind: str

    def fetch(self, progress: ProgressFn) -> SourceResult: ...
