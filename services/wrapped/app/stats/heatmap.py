"""heatmap: yılın her günü için izlenen film sayısı (rewatch'ler ve kısalar dahil, kayıt başına).

En yoğun gün (`busiest_day`): en çok UZUN film; eşitlikte toplam kayıt, sonra en erken tarih.
"""

from __future__ import annotations

import calendar
import datetime as dt
from collections import defaultdict

from app.schemas import DiaryItem, YearData
from app.stats import ayarlar
from app.stats._ortak import tur_sayilari
from app.stats.modeller import GunOzeti, Heatmap


def hesapla(data: YearData) -> Heatmap | None:
    entries = [d for d in data.diary if d.watched_date.year == data.year]
    if len(entries) < ayarlar.HEATMAP_MIN_KAYIT:
        return None
    n = 366 if calendar.isleap(data.year) else 365
    counts = [0] * n
    start = dt.date(data.year, 1, 1)
    for d in entries:
        counts[(d.watched_date - start).days] += 1
    by_day: dict[dt.date, list[DiaryItem]] = defaultdict(list)
    for d in entries:
        by_day[d.watched_date].append(d)

    def ozet(day: dt.date) -> GunOzeti:
        uzun, kisa, bilinmeyen = tur_sayilari(by_day[day])
        return GunOzeti(
            date=day,
            count=len(by_day[day]),
            long_count=uzun,
            short_count=kisa,
            unknown_count=bilinmeyen,
        )

    best = min(
        (ozet(day) for day in by_day),
        key=lambda g: (-g.long_count, -g.count, g.date),
    )
    return Heatmap(
        year=data.year,
        counts=counts,
        max_count=max(counts),
        active_days=sum(1 for c in counts if c),
        counted=len(entries),
        busiest_day=best,
    )
