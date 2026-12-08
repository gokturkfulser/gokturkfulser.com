"""sinema_yasi: izlenen filmlerin çıkış yılına göre yaşı.

Yaş = izleme yılı − çıkış yılı (benzersiz film). Çerçeve: medyan yaş < SINEMA_GUNCEL_ESIK ise
"guncel" (son N yılın payı, bu yılın filmleri), değilse "yas" ("20 yaşında izleyen biri bugün" =
medyan yaş + 20).
"""

from __future__ import annotations

import statistics
from collections import Counter

from app.schemas import YearData
from app.stats import ayarlar
from app.stats._ortak import filmler, ref, yil
from app.stats.modeller import FilmTarihli, OnYil, SinemaYasi


def hesapla(data: YearData) -> SinemaYasi | None:
    films = filmler(data)
    dated = [(f, f.film.release_date) for f in films if yil(f.film.release_date)]
    if len(dated) < ayarlar.SINEMA_MIN_FILM:
        return None
    ages = [data.year - (yil(rd) or data.year) for _, rd in dated]
    med = statistics.median(ages)
    decades = Counter((yil(rd) or 0) // 10 * 10 for _, rd in dated)
    oldest = min(dated, key=lambda x: (x[1] or "", x[0].film.slug))
    newest = max(dated, key=lambda x: (x[1] or "", x[0].film.slug))
    recent = sum(1 for a in ages if a < ayarlar.SINEMA_GUNCEL_YIL)
    return SinemaYasi(
        cerceve="guncel" if med < ayarlar.SINEMA_GUNCEL_ESIK else "yas",
        median_age=float(med),
        hypothetical_age=float(med) + ayarlar.SINEMA_VIZYON_YASI,
        recent_share=round(recent / len(ages), 4),
        recent_films=recent,
        current_year_films=sum(1 for a in ages if a == 0),
        decades=[OnYil(decade=d, count=c) for d, c in sorted(decades.items())],
        oldest=FilmTarihli(film=ref(oldest[0].film), release_date=oldest[1] or ""),
        newest=FilmTarihli(film=ref(newest[0].film), release_date=newest[1] or ""),
        counted=len(dated),
        excluded={"no_release_date": len(films) - len(dated)},
    )
