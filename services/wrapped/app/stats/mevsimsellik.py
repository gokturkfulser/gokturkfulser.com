"""mevsimsellik: ay × tür sayımı ve her türün yıllık payına göre en yüksek "lift"i.

Birim: kayıt (rewatch dahil); bir kayıt türlerinin her birine bir kez sayılır.
lift = (türün o aydaki payı) / (türün yıllık payı); pay = tür kayıt sayısı / türü bilinen kayıt.
"""

from __future__ import annotations

from collections import Counter, defaultdict

from app.schemas import YearData
from app.stats import ayarlar
from app.stats.modeller import AyTur, MevsimBulgu, Mevsimsellik


def hesapla(data: YearData) -> Mevsimsellik | None:
    entries = [d for d in data.diary if d.film.genres]
    if len(entries) < ayarlar.MEVSIM_MIN_KAYIT:
        return None
    per_month: dict[int, Counter[str]] = defaultdict(Counter)
    month_entries: Counter[int] = Counter()
    year_genres: Counter[str] = Counter()
    for d in entries:
        m = d.watched_date.month
        month_entries[m] += 1
        for g in set(d.film.genres):
            per_month[m][g] += 1
            year_genres[g] += 1
    total = len(entries)
    candidates: list[MevsimBulgu] = []
    for m, genres in per_month.items():
        for g, n in genres.items():
            if n < ayarlar.MEVSIM_AYDA_MIN_FILM:
                continue
            lift = (n / month_entries[m]) / (year_genres[g] / total)
            if lift >= ayarlar.MEVSIM_MIN_LIFT:
                candidates.append(MevsimBulgu(genre=g, month=m, count=n, lift=round(lift, 2)))
    # tür başına en iyi ay; sonra en yüksek lift (eşitlikte çok film, sonra erken ay, sonra ad)
    best: dict[str, MevsimBulgu] = {}
    for c in sorted(candidates, key=lambda c: (-c.lift, -c.count, c.month, c.genre)):
        best.setdefault(c.genre, c)
    findings = sorted(best.values(), key=lambda c: (-c.lift, -c.count, c.month, c.genre))
    findings = findings[: ayarlar.MEVSIM_MAX_BULGU]
    if not findings:
        return None
    return Mevsimsellik(
        months=[
            AyTur(month=m, entries=month_entries[m], genres=dict(per_month[m].most_common()))
            for m in sorted(per_month)
        ],
        findings=findings,
        counted=total,
        excluded={"no_genres": len(data.diary) - total},
    )
