"""en_yogun_hafta: en çok UZUN film izlenen ISO haftası (Pazartesi–Pazar), yıl içine kırpılmış.

Yalnızca izleme yılındaki kayıtlar sayılır (yıl dışına taşan günler sayılmaz; `start`/`end`
kırpılır).
Sıralama: uzun film sayısı, eşitlikte toplam kayıt, sonra en erken hafta. Kısa ve runtime'ı
bilinmeyen sayıları ayrıca verilir. Eşik `HAFTA_MIN_FILM` uzun film sayısına uygulanır.
"""

from __future__ import annotations

import datetime as dt
from collections import defaultdict

from app.schemas import DiaryItem, YearData
from app.stats import ayarlar
from app.stats._ortak import sure_turu, tur_sayilari
from app.stats.modeller import HaftaFilm, YogunHafta


def hesapla(data: YearData) -> YogunHafta | None:
    weeks: dict[tuple[int, int], list[DiaryItem]] = defaultdict(list)
    for d in data.diary:
        if d.watched_date.year != data.year:
            continue
        iso = d.watched_date.isocalendar()
        weeks[(iso.year, iso.week)].append(d)
    if not weeks:
        return None

    def anahtar(kv: tuple[tuple[int, int], list[DiaryItem]]) -> tuple:
        return (-tur_sayilari(kv[1])[0], -len(kv[1]), kv[0])

    (iso_year, iso_week), items = min(weeks.items(), key=anahtar)
    uzun, kisa, bilinmeyen = tur_sayilari(items)
    if uzun < ayarlar.HAFTA_MIN_FILM:
        return None
    items.sort(key=lambda d: (d.watched_date, d.film.title))
    monday = dt.date.fromisocalendar(iso_year, iso_week, 1)
    return YogunHafta(
        iso_year=iso_year,
        iso_week=iso_week,
        week_start=monday,
        start=max(monday, dt.date(data.year, 1, 1)),
        end=min(monday + dt.timedelta(days=6), dt.date(data.year, 12, 31)),
        count=len(items),
        long_count=uzun,
        short_count=kisa,
        unknown_count=bilinmeyen,
        films=[
            HaftaFilm(
                slug=d.film.slug,
                title=d.film.title,
                year=d.film.year,
                watched_date=d.watched_date,
                duration=sure_turu(d.film),  # type: ignore[arg-type]
            )
            for d in items
        ],
    )
