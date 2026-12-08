"""en_uzun_seri: ardışık, her gün en az 1 film izlenen en uzun gün dizisi."""

from __future__ import annotations

import datetime as dt

from app.schemas import YearData
from app.stats import ayarlar
from app.stats.modeller import Seri


def hesapla(data: YearData) -> Seri | None:
    days = sorted({d.watched_date for d in data.diary if d.watched_date.year == data.year})
    if not days:
        return None
    best = (1, days[0], days[0])  # eşitlikte en erken seri kalır
    run_start = prev = days[0]
    for day in days[1:]:
        if day - prev != dt.timedelta(days=1):
            run_start = day
        prev = day
        length = (day - run_start).days + 1
        if length > best[0]:
            best = (length, run_start, day)
    if best[0] < ayarlar.SERI_MIN_GUN:
        return None
    return Seri(days=best[0], start=best[1], end=best[2], active_days=len(days))
