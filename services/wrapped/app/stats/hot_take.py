"""hot_take: kullanıcı puanının TMDB ortalamasından sapması.

Uygun film: puanlı + TMDB verisi var + vote_count >= HOT_MIN_OY. Film başına puan = o filmin
puanlı kayıtlarının ortalaması. fark = puan × 2 − vote_average. Endeks = ortalama |fark| /
HOT_TAM_FARK × 100 (100 ile sınırlı).
"""

from __future__ import annotations

from app.schemas import YearData
from app.stats import ayarlar
from app.stats._ortak import FilmOzeti, fark, filmler, ref, yil
from app.stats.modeller import FarkFilm, HotTake


def uygun(data: YearData) -> tuple[list[tuple[FilmOzeti, float, float]], dict[str, int]]:
    """[(film, puan, fark)] ve dışlama sayıları (film bazında)."""
    out: list[tuple[FilmOzeti, float, float]] = []
    excl = {"unrated": 0, "no_tmdb": 0, "low_votes": 0}
    for f in filmler(data):
        r = f.rating
        info = f.film
        if r is None:
            excl["unrated"] += 1
        elif not info.tmdb_enriched or info.vote_average is None or info.vote_count is None:
            excl["no_tmdb"] += 1
        elif info.vote_count < ayarlar.HOT_MIN_OY:
            excl["low_votes"] += 1
        else:
            out.append((f, r, fark(r, info.vote_average)))
    return out, excl


def yas(f: FilmOzeti, izleme_yili: int) -> int | None:
    cikis = yil(f.film.release_date)
    return izleme_yili - cikis if cikis else None


def fark_film(f: FilmOzeti, rating: float, diff: float, izleme_yili: int | None = None) -> FarkFilm:
    return FarkFilm(
        age=yas(f, izleme_yili) if izleme_yili else None,
        film=ref(f.film),
        rating=round(rating, 2),
        vote_average=f.film.vote_average or 0.0,
        vote_count=f.film.vote_count or 0,
        diff=round(diff, 2),
    )


def sevdigin_kotu(
    items: list[tuple[FilmOzeti, float, float]], izleme_yili: int | None = None
) -> FarkFilm | None:
    pos = [i for i in items if i[2] >= ayarlar.HOT_NOTABLE_FARK]
    if not pos:
        return None
    f, r, d = min(pos, key=lambda i: (-i[2], i[0].first_date, i[0].film.slug))
    return fark_film(f, r, d, izleme_yili)


def klasikler(items: list[tuple[FilmOzeti, float, float]]) -> list[tuple[FilmOzeti, float, float]]:
    """begenmedigin_klasik adayları (vote_average/vote_count eşiği), en negatiften başlayarak."""
    neg = [
        i
        for i in items
        if i[2] <= -ayarlar.HOT_NOTABLE_FARK
        and (i[0].film.vote_average or 0) >= ayarlar.KLASIK_MIN_ORTALAMA
        and (i[0].film.vote_count or 0) >= ayarlar.KLASIK_MIN_OY
    ]
    return sorted(neg, key=lambda i: (i[2], i[0].first_date, i[0].film.slug))


def hesapla(data: YearData) -> HotTake | None:
    items, excl = uygun(data)
    if len(items) < ayarlar.HOT_MIN_FILM:
        return None
    mean_abs = sum(abs(d) for _, _, d in items) / len(items)
    cls = klasikler(items)
    en_kotu = fark_film(*cls[0], data.year) if cls else None
    return HotTake(
        index=round(min(100.0, mean_abs / ayarlar.HOT_TAM_FARK * 100), 1),
        mean_abs_diff=round(mean_abs, 2),
        mean_diff=round(sum(d for _, _, d in items) / len(items), 2),
        eligible=len(items),
        sevdigin_kotu_film=sevdigin_kotu(items, data.year),
        begenmedigin_klasik=en_kotu,
        # klasik: film yaşı >= KLASIK_MIN_YAS; yeni ya da tarihsiz film "crowd_favorite"
        begenmedigin_tur=(
            None
            if en_kotu is None
            else "classic"
            if en_kotu.age is not None and en_kotu.age >= ayarlar.KLASIK_MIN_YAS
            else "crowd_favorite"
        ),
        excluded=excl,
    )
