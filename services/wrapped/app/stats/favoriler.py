"""favoriler: yılın en çok 5 favorisi (puanlı + afişli filmler; kuralı `ayarlar.py` "favoriler").

yil_cikanlar: aynı sıralama kuralıyla, yalnızca o yıl ÇIKAN filmlerin ilk 10'u ("yil_cikanlar").
"""

from __future__ import annotations

from app.schemas import YearData
from app.stats import ayarlar
from app.stats._ortak import FilmOzeti, fark, filmler, ref, yil
from app.stats.modeller import FavoriFilm, Favoriler, YilCikanlar


def _aday(f: FilmOzeti) -> FavoriFilm | None:
    """Film başına tek kayıt: en yüksek puan, eşitlikte en son izleme. Puansız film aday değil."""
    puanli = [e for e in f.entries if e.rating is not None]
    if not puanli:
        return None
    secilen = max(puanli, key=lambda e: (e.rating or 0, e.watched_date))
    begeni = [e.liked for e in f.entries if e.liked is not None]
    va, vc = f.film.vote_average, f.film.vote_count
    diff = (
        round(fark(secilen.rating or 0, va), 2)
        if va is not None and (vc or 0) >= ayarlar.HOT_MIN_OY
        else None
    )
    return FavoriFilm(
        **ref(f.film).model_dump(),
        rating=secilen.rating or 0,
        liked=any(begeni) if begeni else None,
        diff=diff,
        watched_date=secilen.watched_date,
    )


def _sirala(adaylar: list[FavoriFilm]) -> list[FavoriFilm]:
    return sorted(
        adaylar,
        key=lambda x: (
            -x.rating,
            x.liked is not True,
            -abs(x.diff or 0.0),
            x.watched_date,
            x.slug,
        ),
    )


def hesapla(data: YearData) -> Favoriler | None:
    adaylar = [
        a
        for f in filmler(data)
        if (a := _aday(f)) and a.poster_id is not None and a.rating >= ayarlar.FAVORI_MIN_PUAN
    ]
    if len(adaylar) < ayarlar.FAVORI_MIN:
        return None
    return Favoriler(films=_sirala(adaylar)[: ayarlar.FAVORI_MAX])


def hesapla_cikanlar(data: YearData) -> YilCikanlar | None:
    """Çıkış yılı: Letterboxd'daki film yılı; yoksa TMDB release_date. Afiş ve alt puan aranmaz."""
    adaylar = [
        a
        for f in filmler(data)
        if (f.film.year or yil(f.film.release_date)) == data.year and (a := _aday(f))
    ]
    if len(adaylar) < ayarlar.CIKANLAR_MIN:
        return None
    return YilCikanlar(films=_sirala(adaylar)[: ayarlar.CIKANLAR_MAX], rated=len(adaylar))
