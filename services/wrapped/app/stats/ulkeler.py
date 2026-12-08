"""ulkeler / diller: production_countries (ISO 3166-1 alpha-2) ve original_language (ISO 639-1).

Birim: benzersiz film; çok ortaklı yapımda film her ülkeye bir kez sayılır.
"""

from __future__ import annotations

from collections import Counter

from app.schemas import YearData
from app.stats import ayarlar
from app.stats._ortak import filmler
from app.stats.modeller import Diller, Ulkeler


def hesapla_ulkeler(data: YearData) -> Ulkeler | None:
    films = filmler(data)
    ok = [f for f in films if f.film.production_countries]
    if len(ok) < ayarlar.ULKE_MIN_FILM:
        return None
    c: Counter[str] = Counter()
    for f in ok:
        c.update(set(f.film.production_countries))
    ordered = sorted(c.items(), key=lambda kv: (-kv[1], kv[0]))
    return Ulkeler(
        countries=dict(ordered),
        country_count=len(c),
        counted=len(ok),
        excluded={
            "no_tmdb": sum(1 for f in films if not f.film.tmdb_enriched),
            "no_countries": sum(
                1 for f in films if f.film.tmdb_enriched and not f.film.production_countries
            ),
        },
    )


def hesapla_diller(data: YearData) -> Diller | None:
    films = filmler(data)
    ok = [f for f in films if f.film.original_language]
    if len(ok) < ayarlar.ULKE_MIN_FILM:
        return None
    c = Counter(f.film.original_language or "" for f in ok)
    ordered = sorted(c.items(), key=lambda kv: (-kv[1], kv[0]))
    return Diller(
        languages=dict(ordered),
        language_count=len(c),
        counted=len(ok),
        excluded={
            "no_tmdb": sum(1 for f in films if not f.film.tmdb_enriched),
            "no_language": sum(
                1 for f in films if f.film.tmdb_enriched and not f.film.original_language
            ),
        },
    )
