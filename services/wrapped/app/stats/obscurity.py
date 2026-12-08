"""obscurity: filmlerin ne kadar bilinmedik olduğu (popularity anlık; vote_count kullanılır).

Medyan log10(vote_count) -> etiket anahtarı (mainstream | balanced | niche; sınırlar ayarlar.py).
"""

from __future__ import annotations

import math
import statistics

from app.schemas import YearData
from app.stats import ayarlar
from app.stats._ortak import filmler, ref
from app.stats.modeller import Obscurity


def etiket(median_log10: float) -> str:
    if median_log10 >= ayarlar.OBS_MAINSTREAM_LOG:
        return "mainstream"
    if median_log10 < ayarlar.OBS_NICHE_LOG:
        return "niche"
    return "balanced"


def hesapla(data: YearData) -> Obscurity | None:
    films = filmler(data)
    ok = [f for f in films if f.film.tmdb_enriched and (f.film.vote_count or 0) >= 1]
    if len(ok) < ayarlar.OBS_MIN_FILM:
        return None
    logs = [math.log10(f.film.vote_count or 1) for f in ok]
    med = statistics.median(logs)
    rarest = min(ok, key=lambda f: (f.film.vote_count or 0, f.first_date, f.film.slug))
    return Obscurity(
        median_log10=round(med, 2),
        median_votes=round(10**med),
        label=etiket(med),
        most_obscure=ref(rarest.film),
        most_obscure_votes=rarest.film.vote_count or 0,
        counted=len(ok),
        excluded={
            "no_tmdb": sum(1 for f in films if not f.film.tmdb_enriched),
            "no_votes": sum(1 for f in films if f.film.tmdb_enriched and not f.film.vote_count),
        },
    )
