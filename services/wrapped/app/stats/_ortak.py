"""Metrikler arası ortak yardımcılar (saf)."""

from __future__ import annotations

import datetime as dt
from dataclasses import dataclass, field

from app.schemas import DiaryItem, FilmInfo, YearData
from app.stats.modeller import FilmRef


def ref(f: FilmInfo) -> FilmRef:
    return FilmRef(
        slug=f.slug,
        title=f.title,
        year=f.year,
        poster_id=f.tmdb_id if f.poster_path else None,
    )


@dataclass
class FilmOzeti:
    """Bir filmin yıl içindeki tüm kayıtlarının özeti (rewatch'ler tek film sayılır)."""

    film: FilmInfo
    entries: list[DiaryItem] = field(default_factory=list)

    @property
    def rating(self) -> float | None:
        r = [e.rating for e in self.entries if e.rating is not None]
        return sum(r) / len(r) if r else None

    @property
    def liked(self) -> bool:
        return any(e.liked for e in self.entries)

    @property
    def first_date(self) -> dt.date:
        return min(e.watched_date for e in self.entries)


def filmler(data: YearData) -> list[FilmOzeti]:
    out: dict[str, FilmOzeti] = {}
    for d in data.diary:
        out.setdefault(d.film.slug, FilmOzeti(d.film)).entries.append(d)
    return list(out.values())


def fark(rating: float, vote_average: float) -> float:
    """Kullanıcı puanı × 2 − TMDB vote_average (0–10 ölçeği)."""
    from app.stats.ayarlar import PUAN_CARPANI

    return rating * PUAN_CARPANI - vote_average


def yil(release_date: str | None) -> int | None:
    if release_date and len(release_date) >= 4 and release_date[:4].isdigit():
        return int(release_date[:4])
    return None


def sure_turu(info: FilmInfo) -> str:
    """ "short" (runtime < KISA_ESIK_DK), "long" ya da "unknown" (runtime yok: ne kısa ne uzun)."""
    from app.stats.ayarlar import KISA_ESIK_DK

    if not info.runtime:
        return "unknown"
    return "short" if info.runtime < KISA_ESIK_DK else "long"


def tur_sayilari(items: list[DiaryItem]) -> tuple[int, int, int]:
    """(uzun, kısa, bilinmeyen) kayıt sayısı."""
    t = [sure_turu(d.film) for d in items]
    return t.count("long"), t.count("short"), t.count("unknown")
