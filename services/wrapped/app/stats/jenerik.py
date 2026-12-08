"""jenerik: yılın yönetmenleri ve en çok görülen oyuncuları (kapanış jeneriği için)."""

from __future__ import annotations

from collections import Counter
from collections.abc import Callable

from app.schemas import FilmInfo, YearData
from app.stats import ayarlar
from app.stats._ortak import filmler
from app.stats.modeller import Jenerik, JenerikKisi


def _en_cok(infos: list[FilmInfo], names: Callable[[FilmInfo], list[str]]) -> list[JenerikKisi]:
    sayac: Counter[str] = Counter()
    for info in infos:
        sayac.update({n for n in names(info) if n})  # film başına bir kez
    ilk = sorted(sayac.items(), key=lambda kv: (-kv[1], kv[0]))[: ayarlar.JENERIK_MAX]
    return [JenerikKisi(name=n, films=c) for n, c in ilk]


def hesapla(data: YearData) -> Jenerik | None:
    infos = [f.film for f in filmler(data)]
    yon = _en_cok(infos, lambda i: i.directors)
    oyun = _en_cok(infos, lambda i: i.cast[: ayarlar.OYUNCU_BILLING])
    if not yon and not oyun:
        return None
    return Jenerik(directors=yon, cast=oyun)
