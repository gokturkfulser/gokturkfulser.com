"""Stats çıktı modelleri (pydantic). Hiçbir alan kullanıcıya gösterilecek metin değildir."""

from __future__ import annotations

import datetime as dt
from typing import Literal

from pydantic import BaseModel, Field


class FilmRef(BaseModel):
    slug: str
    title: str
    year: int | None
    # tmdb_id, yalnızca posteri bilinen filmlerde (/posters/{poster_id}/<boyut>.jpg); yoksa None
    poster_id: int | None = None


class GunOzeti(BaseModel):
    """Bir günün (ya da haftanın) kayıtları: count = hepsi, long/short/unknown süre türüne göre."""

    date: dt.date
    count: int
    long_count: int
    short_count: int
    unknown_count: int


class Heatmap(BaseModel):
    year: int
    counts: list[int]  # yılın her günü (0 = 1 Ocak); uzunluk 365/366
    max_count: int
    active_days: int
    counted: int
    busiest_day: GunOzeti  # en çok UZUN film; eşitlikte toplam kayıt, sonra erken tarih


class Seri(BaseModel):
    days: int
    start: dt.date
    end: dt.date
    active_days: int  # yılda en az 1 film izlenen toplam gün


class HaftaFilm(FilmRef):
    watched_date: dt.date
    duration: Literal["long", "short", "unknown"]  # runtime >= / < KISA_ESIK_DK / yok


class YogunHafta(BaseModel):
    iso_year: int
    iso_week: int
    week_start: dt.date  # ISO Pazartesi (yıl dışına taşabilir)
    start: dt.date  # haftanın yıl içine kırpılmış ilk günü
    end: dt.date  # haftanın yıl içine kırpılmış son günü
    count: int  # yıl içindeki tüm kayıtlar
    long_count: int
    short_count: int
    unknown_count: int
    films: list[HaftaFilm]


class MaratonGunu(BaseModel):
    date: dt.date
    count: int
    long_count: int
    short_count: int
    runtime_minutes: int  # yalnızca runtime'ı bilinen filmler (kısalar dahil)
    films_without_runtime: int
    films: list[FilmRef]


class Maraton(BaseModel):
    top: MaratonGunu
    days: list[MaratonGunu]  # en büyükten küçüğe
    excluded: dict[str, int] = Field(default_factory=dict)


class Karsilastirma(BaseModel):
    key: str
    minutes: int
    ratio: float  # toplam süre / bu süre


class ToplamSure(BaseModel):
    minutes: int
    hours: int  # tam saat
    days_part: int  # "X gün Y saat" için
    hours_part: int
    minutes_part: int
    counted: int
    comparisons: list[Karsilastirma]  # uzundan kısaya
    featured: str | None  # toplamı aşmayan en uzun karşılaştırmanın anahtarı
    excluded: dict[str, int]


class AyTur(BaseModel):
    month: int
    entries: int  # türü bilinen kayıt
    genres: dict[str, int]


class MevsimBulgu(BaseModel):
    genre: str
    month: int
    count: int
    lift: float


class Mevsimsellik(BaseModel):
    months: list[AyTur]
    findings: list[MevsimBulgu]
    counted: int
    excluded: dict[str, int]


class FarkFilm(BaseModel):
    film: FilmRef
    rating: float  # 0,5–5
    vote_average: float
    vote_count: int
    diff: float  # puan × 2 − vote_average
    age: int | None = None  # izleme yılı − çıkış yılı (çıkış tarihi yoksa None)


class HotTake(BaseModel):
    index: float  # 0–100
    mean_abs_diff: float
    mean_diff: float  # işaretli: + TMDB'den cömert, − cimri
    eligible: int
    sevdigin_kotu_film: FarkFilm | None
    begenmedigin_klasik: FarkFilm | None
    begenmedigin_tur: (
        Literal["classic", "crowd_favorite"] | None
    )  # yaş >= KLASIK_MIN_YAS ise classic
    excluded: dict[str, int]


class Obscurity(BaseModel):
    median_log10: float
    median_votes: int
    label: str  # mainstream | balanced | niche
    most_obscure: FilmRef
    most_obscure_votes: int
    counted: int
    excluded: dict[str, int]


class OnYil(BaseModel):
    decade: int
    count: int


class FilmTarihli(BaseModel):
    film: FilmRef
    release_date: str


class SinemaYasi(BaseModel):
    cerceve: Literal["guncel", "yas"]  # medyan yaş < SINEMA_GUNCEL_ESIK -> guncel
    median_age: float  # izleme yılı − çıkış yılı, medyan
    hypothetical_age: float  # 20 yaşında vizyonda izleyen biri bugün ("yas" çerçevesi)
    recent_share: float  # son SINEMA_GUNCEL_YIL yılın filmlerinin payı, 0–1 ("guncel" çerçevesi)
    recent_films: int
    current_year_films: int  # izleme yılında çıkan film sayısı
    decades: list[OnYil]
    oldest: FilmTarihli
    newest: FilmTarihli
    counted: int
    excluded: dict[str, int]


class Ulkeler(BaseModel):
    countries: dict[str, int]  # ISO 3166-1 alpha-2 -> film sayısı (çoktan aza)
    country_count: int
    counted: int
    excluded: dict[str, int]


class Diller(BaseModel):
    languages: dict[str, int]  # ISO 639-1 -> film sayısı
    language_count: int
    counted: int
    excluded: dict[str, int]


class FilmOdulu(BaseModel):
    film: FilmRef
    rating: float | None = None
    liked: bool | None = None
    runtime: int | None = None
    release_date: str | None = None
    vote_average: float | None = None
    vote_count: int | None = None
    diff: float | None = None
    watched_date: dt.date | None = None


class Kisi(BaseModel):
    name: str
    films: int
    rated_films: int
    avg_rating: float | None
    film_refs: list[FilmRef]
    person_id: int | None = None  # TMDB kişi kimliği (eski/id'siz veride None)
    has_portrait: bool = False  # true ise GET /people/{person_id}/w185.jpg


class KisiOzet(BaseModel):
    """Sıralamada 2. ve 3. kişi (küçük portre + ad + film sayısı)."""

    name: str
    films: int
    person_id: int | None = None
    has_portrait: bool = False


class Kisiler(BaseModel):
    yonetmen: Kisi | None
    oyuncu: Kisi | None
    yonetmen_diger: list[KisiOzet] = []  # 2. ve 3. (en az ODUL_KISI_MIN_FILM film; yoksa boş)
    oyuncu_diger: list[KisiOzet] = []


class KisaSeri(BaseModel):
    name: str  # başlık öneki ("X: ..." / "X - ...")
    count: int  # farklı kısa film


class KisaFilmler(BaseModel):
    count: int  # kısa kayıt sayısı (rewatch'ler dahil, toplam_sure ile aynı kural)
    minutes: int
    series: KisaSeri | None
    second_series: KisaSeri | None
    unknown_episodes: int  # serilerdeki runtime'ı bilinmeyen bölümler (dakikaya girmez)
    excluded: dict[str, int]


class Oduller(BaseModel):
    yilin_filmi: FilmOdulu | None
    hayal_kirikligi: FilmOdulu | None
    en_uzun_yolculuk: FilmOdulu | None
    en_kisa: FilmOdulu | None
    en_eski: FilmOdulu | None
    excluded: dict[str, int]


class MozaikFilm(FilmRef):
    color: str | None = None  # baskın renk "#rrggbb" (yoksa None)


class PosterMozaik(BaseModel):
    films: list[MozaikFilm]  # sıralı: renkli (ton, açıklık) -> gri/renksiz -> posterisiz
    with_poster: int
    without_poster: int


class PaletRenk(BaseModel):
    hex: str
    name: str  # en yakın adlandırılmış renk anahtarı (ayarlar.RENK_ADLARI): rust, straw, harbour…
    films: int  # bu renge oy veren film sayısı
    example: FilmRef  # baskın rengi bu renge en yakın film


class YilinPaleti(BaseModel):
    colors: list[PaletRenk]  # çoktan aza
    voters: int  # oy veren (renkli) film
    gray_films: int  # baskın rengi gri/renksiz: oy vermez
    without_color: int  # posteri/rengi olmayan film


class FavoriFilm(FilmRef):
    rating: float  # 0,5–5
    liked: bool | None = None
    diff: float | None = None  # puan × 2 − vote_average (vote_count yetersizse None)
    watched_date: dt.date


class Favoriler(BaseModel):
    films: list[FavoriFilm]  # 3–5 film, 1. sıra en favori


class YilCikanlar(BaseModel):
    films: list[FavoriFilm]  # 5–10 film, 1. sıra en yüksek
    rated: int  # o yıl çıkan ve puanlanan film sayısı (listeye girmeyenler dahil)


class JenerikKisi(BaseModel):
    name: str
    films: int  # yıl içindeki benzersiz film


class Jenerik(BaseModel):
    directors: list[JenerikKisi]  # en çok 12; film sayısı çoktan aza, eşitlikte ad
    cast: list[JenerikKisi]  # en çok 12 (billing sırası ilk 5 oyuncu)


class Stats(BaseModel):
    username: str  # görüntü adı (ZIP'te profile.csv)
    year: int
    entries: int
    unique_films: int
    enriched_films: int
    heatmap: Heatmap | None
    en_uzun_seri: Seri | None
    en_yogun_hafta: YogunHafta | None
    maraton_gunleri: Maraton | None
    toplam_sure: ToplamSure | None
    mevsimsellik: Mevsimsellik | None
    hot_take: HotTake | None
    obscurity: Obscurity | None
    sinema_yasi: SinemaYasi | None
    ulkeler: Ulkeler | None
    diller: Diller | None
    kisa_filmler: KisaFilmler | None
    kisiler: Kisiler | None
    oduller: Oduller | None
    poster_mozaik: PosterMozaik | None
    yilin_paleti: YilinPaleti | None
    favoriler: Favoriler | None
    yil_cikanlar: YilCikanlar | None
    jenerik: Jenerik | None
