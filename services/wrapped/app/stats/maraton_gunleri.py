"""maraton_gunleri: günün bilinen runtime toplamı >= 300 dk YA DA o gün >= 3 UZUN (>= 40 dk) film.

Sayıya dayalı koşulu kısa filmler ve runtime'ı bilinmeyenler şişirmez (yalnızca uzunlar sayılır).
"""

from __future__ import annotations

import datetime as dt
from collections import defaultdict

from app.schemas import DiaryItem, YearData
from app.stats import ayarlar
from app.stats._ortak import ref, tur_sayilari
from app.stats.modeller import Maraton, MaratonGunu


def hesapla(data: YearData) -> Maraton | None:
    by_day: dict[dt.date, list[DiaryItem]] = defaultdict(list)
    for d in data.diary:
        by_day[d.watched_date].append(d)
    days: list[MaratonGunu] = []
    for day, items in by_day.items():
        runtime = sum(d.film.runtime or 0 for d in items)
        uzun, kisa, _ = tur_sayilari(items)
        if uzun >= ayarlar.MARATON_MIN_FILM or runtime >= ayarlar.MARATON_MIN_DAKIKA:
            days.append(
                MaratonGunu(
                    date=day,
                    count=len(items),
                    long_count=uzun,
                    short_count=kisa,
                    runtime_minutes=runtime,
                    films_without_runtime=sum(1 for d in items if not d.film.runtime),
                    films=[ref(d.film) for d in sorted(items, key=lambda d: d.film.title)],
                )
            )
    if not days:
        return None
    # en büyük: toplam süre, sonra film sayısı, sonra en erken tarih
    days.sort(key=lambda m: (-m.runtime_minutes, -m.count, m.date))
    return Maraton(
        top=days[0],
        days=days,
        excluded={"no_runtime": sum(m.films_without_runtime for m in days)},
    )
