"""Normalize şema (SQLAlchemy 2): tek yer. Filmler kullanıcılar arasında ortak cache'tir."""

from __future__ import annotations

import datetime as dt

from sqlalchemy import (
    JSON,
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    UniqueConstraint,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


def utcnow() -> dt.datetime:
    return dt.datetime.now(dt.UTC).replace(tzinfo=None)


class Base(DeclarativeBase):
    pass


class Profile(Base):
    __tablename__ = "profiles"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    username: Mapped[str] = mapped_column(String(64), unique=True)  # küçük harf
    created_at: Mapped[dt.datetime] = mapped_column(DateTime, default=utcnow)


class Snapshot(Base):
    """ZIP verisi: kullanıcı adından bağımsız, tahmin edilemez id'li anlık görüntü.

    id = secrets.token_urlsafe(16) (>= 128 bit); link bilen herkes okuyabilir. Silmek için
    `owner_token` gerekir; DB'de yalnızca SHA-256 özeti saklanır.
    """

    __tablename__ = "snapshots"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    owner_token_hash: Mapped[str] = mapped_column(String(64))
    display_username: Mapped[str | None] = mapped_column(
        String(64)
    )  # profile.csv; yalnızca görüntü
    created_at: Mapped[dt.datetime] = mapped_column(DateTime, default=utcnow)


class Import(Base):
    __tablename__ = "imports"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)  # uuid4
    profile_id: Mapped[int | None] = mapped_column(ForeignKey("profiles.id", ondelete="CASCADE"))
    # ZIP importunun yazdığı snapshot (POST anında oluşur; başarısızsa silinir)
    snapshot_id: Mapped[str | None] = mapped_column(
        ForeignKey("snapshots.id", ondelete="CASCADE"), index=True
    )
    kind: Mapped[str] = mapped_column(String(8))  # 'scrape' | 'zip'
    year: Mapped[int | None] = mapped_column(Integer)  # scrape için
    status: Mapped[str] = mapped_column(String(8), default="pending")  # pending|running|done|failed
    progress: Mapped[int] = mapped_column(Integer, default=0)
    # aşama makine kodudur (metin değil); geçerli/toplam bazı aşamalarda sayaçtır
    stage_code: Mapped[str] = mapped_column(String(40), default="queued")
    stage_current: Mapped[int | None] = mapped_column(Integer)
    stage_total: Mapped[int | None] = mapped_column(Integer)
    error_code: Mapped[str | None] = mapped_column(String(40))
    created_at: Mapped[dt.datetime] = mapped_column(DateTime, default=utcnow)
    finished_at: Mapped[dt.datetime | None] = mapped_column(DateTime)
    # ZIP: story'si açılabilecek ilk yıl hazır olunca dolar (status hâlâ 'running' olabilir: diğer
    # yıllar/watchlist arka planda sürer). background_progress: arka plan işi yüzdesi (0-100).
    ready_year: Mapped[int | None] = mapped_column(Integer)
    background_progress: Mapped[int | None] = mapped_column(Integer)
    # scrape'te kullanıcı adı (profil işlem sırasında oluşur); ZIP'te profile.csv'deki ad (yalnızca
    # görüntü için; hiçbir veri bu ada bağlanmaz).
    username: Mapped[str | None] = mapped_column(String(64))
    # ZIP içeriği diske/DB'ye yazılmaz; yalnızca ayrıştırılmış normalize veri çalışma süresince
    # bellekte (worker kuyruğu) tutulur. Restart'ta bekleyen ZIP işi kaybolur -> failed.


class ImportDaily(Base):
    """Günlük import sayaçları (kişisel veri yok). Snapshot silinse de (retention) kalır."""

    __tablename__ = "import_daily"

    day: Mapped[dt.date] = mapped_column(Date, primary_key=True)
    ok: Mapped[int] = mapped_column(Integer, default=0)
    failed: Mapped[int] = mapped_column(Integer, default=0)
    seconds: Mapped[float] = mapped_column(Float, default=0.0)  # başarılı importların toplam süresi
    films: Mapped[int] = mapped_column(Integer, default=0)


class LetterboxdRequest(Base):
    """Letterboxd'a atılan her HTTP isteği (kayan pencere bütçesi bu tablodan sayılır)."""

    __tablename__ = "letterboxd_requests"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    at: Mapped[dt.datetime] = mapped_column(DateTime, index=True, default=utcnow)


class ServiceState(Base):
    """Küçük anahtar-değer durumu (ör. `letterboxd_blocked_until`); restart'ta korunur."""

    __tablename__ = "service_state"

    key: Mapped[str] = mapped_column(String(40), primary_key=True)
    value: Mapped[str] = mapped_column(String(80))


class Film(Base):
    __tablename__ = "films"

    letterboxd_slug: Mapped[str] = mapped_column(String(200), primary_key=True)
    title: Mapped[str] = mapped_column(String(300))
    year: Mapped[int | None] = mapped_column(Integer)
    letterboxd_uri: Mapped[str | None] = mapped_column(String(200), index=True)
    tmdb_id: Mapped[int | None] = mapped_column(Integer, index=True)
    tmdb_type: Mapped[str | None] = mapped_column(String(8))  # 'movie' | 'tv'
    # tmdb_id nasıl bulundu: 'letterboxd' (film sayfası) | 'search' (TMDB araması) | None
    tmdb_match: Mapped[str | None] = mapped_column(String(12))
    tmdb_match_confidence: Mapped[float | None] = mapped_column(Float)  # 'search' için 0-1
    # Eşik altı (< 0.7) en iyi arama adayı: eşleşme sayılmaz, yalnızca inceleme için saklanır
    tmdb_candidate_id: Mapped[int | None] = mapped_column(Integer)
    tmdb_candidate_title: Mapped[str | None] = mapped_column(String(300))
    tmdb_candidate_year: Mapped[int | None] = mapped_column(Integer)
    tmdb_candidate_score: Mapped[float | None] = mapped_column(Float)
    tmdb_json: Mapped[dict | None] = mapped_column(JSON(none_as_null=True))
    tmdb_fetched_at: Mapped[dt.datetime | None] = mapped_column(DateTime)
    # film sayfası denendi mi (tmdb_id bulunamadıysa tekrar tekrar çekme)
    page_fetched_at: Mapped[dt.datetime | None] = mapped_column(DateTime)
    # poster_colors aşaması (film başına bir kez; poster yoksa/indirilemezse null kalır)
    poster_dominant: Mapped[str | None] = mapped_column(String(7))  # "#rrggbb"
    poster_palette: Mapped[list | None] = mapped_column(JSON(none_as_null=True))  # 3 hex
    poster_hue: Mapped[float | None] = mapped_column(Float)  # 0-360
    poster_lightness: Mapped[float | None] = mapped_column(Float)  # 0-1
    poster_saturation: Mapped[float | None] = mapped_column(Float)  # 0-1
    poster_gray: Mapped[bool | None] = mapped_column(Boolean)  # renkli piksel yok
    poster_colors_at: Mapped[dt.datetime | None] = mapped_column(DateTime)  # denendi


class Person(Base):
    """TMDB kişisi (yönetmen/oyuncu): portre ucu yalnızca burada profile_path'i bilinenleri sunar.

    Film zenginleştirilirken ve people backfill'inde doldurulur; filmler gibi ortak cache'tir.
    """

    __tablename__ = "people"

    tmdb_person_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(200))
    profile_path: Mapped[str | None] = mapped_column(String(80))
    updated_at: Mapped[dt.datetime] = mapped_column(DateTime, default=utcnow)


class DiaryEntry(Base):
    __tablename__ = "diary_entries"
    __table_args__ = (
        Index("ix_diary_profile_date", "profile_id", "watched_date"),
        Index("ix_diary_snapshot_date", "snapshot_id", "watched_date"),
        CheckConstraint("(profile_id IS NULL) <> (snapshot_id IS NULL)", name="ck_diary_owner"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    profile_id: Mapped[int | None] = mapped_column(ForeignKey("profiles.id", ondelete="CASCADE"))
    snapshot_id: Mapped[str | None] = mapped_column(ForeignKey("snapshots.id", ondelete="CASCADE"))
    film_slug: Mapped[str] = mapped_column(ForeignKey("films.letterboxd_slug"))
    watched_date: Mapped[dt.date] = mapped_column(Date)
    logged_date: Mapped[dt.date | None] = mapped_column(Date)
    rating: Mapped[float | None] = mapped_column(Float)  # 0.5–5
    rewatch: Mapped[bool] = mapped_column(Boolean, default=False)
    # scrape'te anonim diary görünümü beğeniyi göstermez -> None (bilinmiyor)
    liked: Mapped[bool | None] = mapped_column(Boolean)
    has_review: Mapped[bool] = mapped_column(Boolean, default=False)
    tags: Mapped[list] = mapped_column(JSON, default=list)
    source: Mapped[str] = mapped_column(String(8))
    import_id: Mapped[str | None] = mapped_column(ForeignKey("imports.id", ondelete="SET NULL"))


class WatchlistItem(Base):
    __tablename__ = "watchlist_items"
    __table_args__ = (
        UniqueConstraint("profile_id", "film_slug"),
        UniqueConstraint("snapshot_id", "film_slug"),
        CheckConstraint("(profile_id IS NULL) <> (snapshot_id IS NULL)", name="ck_wl_owner"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    profile_id: Mapped[int | None] = mapped_column(ForeignKey("profiles.id", ondelete="CASCADE"))
    snapshot_id: Mapped[str | None] = mapped_column(ForeignKey("snapshots.id", ondelete="CASCADE"))
    film_slug: Mapped[str] = mapped_column(ForeignKey("films.letterboxd_slug"))
    added_date: Mapped[dt.date | None] = mapped_column(Date)
    source: Mapped[str] = mapped_column(String(8))


class RatingItem(Base):
    """ZIP ratings.csv: diary dışı dahil tüm puanlar (film başına son puan)."""

    __tablename__ = "ratings"
    __table_args__ = (
        UniqueConstraint("profile_id", "film_slug"),
        UniqueConstraint("snapshot_id", "film_slug"),
        CheckConstraint("(profile_id IS NULL) <> (snapshot_id IS NULL)", name="ck_rt_owner"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    profile_id: Mapped[int | None] = mapped_column(ForeignKey("profiles.id", ondelete="CASCADE"))
    snapshot_id: Mapped[str | None] = mapped_column(ForeignKey("snapshots.id", ondelete="CASCADE"))
    film_slug: Mapped[str] = mapped_column(ForeignKey("films.letterboxd_slug"))
    rating: Mapped[float] = mapped_column(Float)
    rated_date: Mapped[dt.date | None] = mapped_column(Date)
    source: Mapped[str] = mapped_column(String(8))


class LikeItem(Base):
    """ZIP likes/films.csv."""

    __tablename__ = "likes"
    __table_args__ = (
        UniqueConstraint("profile_id", "film_slug"),
        UniqueConstraint("snapshot_id", "film_slug"),
        CheckConstraint("(profile_id IS NULL) <> (snapshot_id IS NULL)", name="ck_lk_owner"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    profile_id: Mapped[int | None] = mapped_column(ForeignKey("profiles.id", ondelete="CASCADE"))
    snapshot_id: Mapped[str | None] = mapped_column(ForeignKey("snapshots.id", ondelete="CASCADE"))
    film_slug: Mapped[str] = mapped_column(ForeignKey("films.letterboxd_slug"))
    liked_date: Mapped[dt.date | None] = mapped_column(Date)
    source: Mapped[str] = mapped_column(String(8))
