"""favoriler: yılın en çok 5 favorisi (puanlı + afişli filmler; kuralı `ayarlar.py` "favoriler")."""

from __future__ import annotations

from app.schemas import YearData
from app.stats import ayarlar
from app.stats._ortak import fark, filmler, ref
from app.stats.modeller import FavoriFilm, Favoriler


def hesapla(data: YearData) -> Favoriler | None:
    adaylar: list[FavoriFilm] = []
    for f in filmler(data):
        puanli = [e for e in f.entries if e.rating is not None]
        r = ref(f.film)
        if not puanli or r.poster_id is None:
            continue
        if max(e.rating or 0 for e in puanli) < ayarlar.FAVORI_MIN_PUAN:
            continue
        # tek kayıt: en yüksek puan, eşitlikte en son izleme
        secilen = max(puanli, key=lambda e: (e.rating or 0, e.watched_date))
        begeni = [e.liked for e in f.entries if e.liked is not None]
        va, vc = f.film.vote_average, f.film.vote_count
        diff = (
            round(fark(secilen.rating or 0, va), 2)
            if va is not None and (vc or 0) >= ayarlar.HOT_MIN_OY
            else None
        )
        adaylar.append(
            FavoriFilm(
                **r.model_dump(),
                rating=secilen.rating or 0,
                liked=any(begeni) if begeni else None,
                diff=diff,
                watched_date=secilen.watched_date,
            )
        )
    if len(adaylar) < ayarlar.FAVORI_MIN:
        return None
    adaylar.sort(
        key=lambda x: (
            -x.rating,
            x.liked is not True,
            -abs(x.diff or 0.0),
            x.watched_date,
            x.slug,
        )
    )
    return Favoriler(films=adaylar[: ayarlar.FAVORI_MAX])
