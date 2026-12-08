"""API şemaları (pydantic). `YearData` sonraki fazın girdisidir; README'de belgelidir."""

from __future__ import annotations

import datetime as dt
from typing import Literal

from pydantic import BaseModel, Field


class ScrapeRequest(BaseModel):
    username: str = Field(pattern=r"^[A-Za-z0-9_]{2,32}$")
    year: int = Field(ge=1900, le=2100)


class ImportStatus(BaseModel):
    id: str
    kind: Literal["scrape", "zip"]
    year: int | None
    username: str | None
    snapshot_id: str | None  # yalnızca ZIP: sonuç GET /snapshots/{snapshot_id}/years/{yıl}
    status: Literal["pending", "running", "done", "failed"]
    progress: int
    stage_code: str  # makine kodu; metin arayüzde üretilir
    stage_current: int | None = None
    stage_total: int | None = None
    error_code: str | None
    created_at: dt.datetime
    finished_at: dt.datetime | None
    # Yalnızca ZIP: bu yıl için veri hazır (story açılabilir). status hâlâ "running" olabilir;
    # kalan yıllar/watchlist arka planda sürer (background_progress 0-100), bitince "done".
    ready_year: int | None = None
    background_progress: int | None = None
    # Yalnızca POST /imports/scrape yanıtında True: son `scrape_fresh_hours` içinde başarılı bir
    # alım zaten var, yeni iş açılmadı; bu o alımın kaydıdır (finished_at: ne zaman alındı).
    reused: bool = False
    # Yalnızca bekleyen (pending) işler: kuyruk sırası (1 = sıradaki), tahmini bekleme, neden.
    queue_position: int | None = None
    estimated_wait_seconds: int | None = None
    wait_reason: Literal["budget", "breaker"] | None = None
    blocked_until: dt.datetime | None = None  # devre kesici açıkken (UTC)


class ZipImportCreated(ImportStatus):
    """POST /imports/zip yanıtı. owner_token yalnızca burada, bir kez döner (DB'de özeti)."""

    owner_token: str


class TmdbCandidate(BaseModel):
    """Eşik altı (< 0.7) en iyi arama adayı: eşleşme SAYILMAZ, yalnızca inceleme içindir."""

    id: int
    title: str | None
    year: int | None
    score: float


class PersonRef(BaseModel):
    id: int  # TMDB kişi kimliği
    name: str
    has_portrait: bool  # true ise portre GET /people/{id}/w185.jpg


class FilmInfo(BaseModel):
    slug: str
    title: str
    year: int | None
    letterboxd_uri: str | None
    tmdb_id: int | None
    tmdb_match: Literal["letterboxd", "search"] | None
    tmdb_match_confidence: float | None
    tmdb_enriched: bool
    tmdb_candidate: TmdbCandidate | None = None  # yalnızca eşleşmemiş filmlerde
    runtime: int | None = None
    genres: list[str] = []
    production_countries: list[str] = []
    original_language: str | None = None
    popularity: float | None = None
    vote_average: float | None = None
    vote_count: int | None = None
    release_date: str | None = None
    poster_path: str | None = None
    backdrop_path: str | None = None
    poster_dominant: str | None = None  # "#rrggbb"; poster_colors aşaması
    poster_palette: list[str] = []
    poster_hue: float | None = None
    poster_lightness: float | None = None
    poster_saturation: float | None = None
    poster_gray: bool | None = None
    directors: list[str] = []
    cast: list[str] = []
    director_people: list[PersonRef] = []
    cast_people: list[PersonRef] = []  # billing sırası, en çok 10


class DiaryItem(BaseModel):
    watched_date: dt.date
    logged_date: dt.date | None
    rating: float | None
    rewatch: bool
    liked: bool | None  # scrape'te bilinmiyor (None)
    has_review: bool
    review_text: str | None
    tags: list[str]
    source: Literal["scrape", "zip"]
    film: FilmInfo


class WatchlistEntry(BaseModel):
    added_date: dt.date | None
    source: Literal["scrape", "zip"]
    film: FilmInfo


class YearCounts(BaseModel):
    diary_entries: int
    unique_films: int
    rewatches: int
    reviews: int
    rated_entries: int
    liked_entries: int | None  # None: beğeni bilgisi yok (scrape)
    total_runtime_minutes: int  # TMDB runtime'ı olan kayıtların toplamı (rewatch dahil)
    entries_without_runtime: int
    watchlist: int
    rating_distribution: dict[str, int]  # "0.5".."5.0" -> kayıt sayısı; "unrated" puansız
    tmdb_unmatched_films: int


class YearData(BaseModel):
    username: str
    year: int
    sources: dict[str, str | None]  # {"diary": "zip"|"scrape"|"mixed", "watchlist": ...}
    # False: bu veri scrape kaynaklı; watchlist yalnızca ZIP ile görünür (watchlist boş döner)
    watchlist_available: bool = True
    counts: YearCounts
    diary: list[DiaryItem]
    watchlist: list[WatchlistEntry]
    tmdb_unmatched: list[FilmInfo]
