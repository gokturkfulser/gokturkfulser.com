"""toplam_sure: izlenen toplam dakika (rewatch dahil, runtime'ı olan kayıtlar) + karşılaştırma."""

from __future__ import annotations

from app.schemas import YearData
from app.stats import ayarlar
from app.stats.modeller import Karsilastirma, ToplamSure


def hesapla(data: YearData) -> ToplamSure | None:
    counted = [d for d in data.diary if d.film.runtime]
    minutes = sum(d.film.runtime or 0 for d in counted)
    if minutes < ayarlar.TOPLAM_MIN_DAKIKA:
        return None
    comps = sorted(
        (
            Karsilastirma(key=k, minutes=m, ratio=round(minutes / m, 2))
            for k, m in ayarlar.KARSILASTIRMALAR
        ),
        key=lambda c: -c.minutes,
    )
    fits = [c for c in comps if c.minutes <= minutes]
    return ToplamSure(
        minutes=minutes,
        hours=minutes // 60,
        days_part=minutes // 1440,
        hours_part=(minutes % 1440) // 60,
        minutes_part=minutes % 60,
        counted=len(counted),
        comparisons=comps,
        featured=fits[0].key if fits else None,
        excluded={"no_runtime": len(data.diary) - len(counted)},
    )
