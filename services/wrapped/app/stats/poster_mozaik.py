"""poster_mozaik: yılın benzersiz filmleri, renge göre sıralı (kapaktan sonraki mozaik slaytı).

Sıra: renkli posterler (12 ton kovası, kova içinde açıklık; yön kovadan kovaya dönüşümlü,
"yılan" düzeni: komşu kovaların uçları aynı açıklıkta buluşur, satır satır okununca renk geçişi
kesintisiz görünür), sonra posteri olup rengi gri/yok olanlar (açıklığa göre), en sonda posteri
olmayanlar. Eşitlikte slug. Ayrıntı: `ayarlar.py` "poster_mozaik".
Posteri bilinen film sayısı MOZAIK_MIN_POSTER altındaysa None.
"""

from __future__ import annotations

from app.schemas import FilmInfo, YearData
from app.stats import ayarlar
from app.stats._ortak import filmler, ref
from app.stats.modeller import MozaikFilm, PosterMozaik


def gri_mi(f: FilmInfo) -> bool:
    return (
        f.poster_dominant is None
        or bool(f.poster_gray)
        or (f.poster_saturation or 0) < ayarlar.MOZAIK_GRI_DOYGUNLUK
    )


def _anahtar(f: FilmInfo) -> tuple[int, int, float, str]:
    if not f.poster_path:
        return (2, 0, 0.0, f.slug)
    acik = f.poster_lightness or 0.0
    if gri_mi(f):
        return (1, 0, acik, f.slug)
    kova = min(int((f.poster_hue or 0) // ayarlar.MOZAIK_TON_DILIMI), ayarlar.MOZAIK_KOVA - 1)
    # Çift kovada koyudan açığa, tek kovada açıktan koyuya (yılan).
    return (0, kova, acik if kova % 2 == 0 else -acik, f.slug)


def hesapla(data: YearData) -> PosterMozaik | None:
    infos = sorted((o.film for o in filmler(data)), key=_anahtar)
    with_poster = sum(1 for f in infos if f.poster_path)
    if with_poster < ayarlar.MOZAIK_MIN_POSTER:
        return None
    return PosterMozaik(
        films=[MozaikFilm(**ref(f).model_dump(), color=f.poster_dominant) for f in infos],
        with_poster=with_poster,
        without_poster=len(infos) - with_poster,
    )
