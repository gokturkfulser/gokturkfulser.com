"""kisiler: yılın yönetmeni ve oyuncusu (ödül değil; kendi slaytı).

En çok benzersiz film; eşitlikte ortalama puan (yüksek), sonra ad. En az ODUL_KISI_MIN_FILM film.
Oyuncu: yalnızca billing sırası ilk OYUNCU_BILLING.
"""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Callable

from app.schemas import FilmInfo, YearData
from app.stats import ayarlar
from app.stats._ortak import FilmOzeti, filmler, ref
from app.stats.modeller import Kisi, Kisiler


def _kisi(films: list[FilmOzeti], names: Callable[[FilmInfo], list[str]]) -> Kisi | None:
    by_name: dict[str, list[FilmOzeti]] = defaultdict(list)
    for f in films:
        for n in dict.fromkeys(names(f.film)):  # film başına bir kez
            by_name[n].append(f)
    if not by_name:
        return None

    def avg(fs: list[FilmOzeti]) -> float:
        r = [x.rating for x in fs if x.rating is not None]
        return sum(r) / len(r) if r else -1.0

    name, fs = min(by_name.items(), key=lambda kv: (-len(kv[1]), -avg(kv[1]), kv[0]))
    if len(fs) < ayarlar.ODUL_KISI_MIN_FILM:
        return None
    rated = [x.rating for x in fs if x.rating is not None]
    return Kisi(
        name=name,
        films=len(fs),
        rated_films=len(rated),
        avg_rating=round(sum(rated) / len(rated), 2) if rated else None,
        film_refs=[ref(x.film) for x in sorted(fs, key=lambda x: (x.first_date, x.film.slug))],
    )


def hesapla(data: YearData) -> Kisiler | None:
    films = filmler(data)
    yonetmen = _kisi(films, lambda i: i.directors)
    oyuncu = _kisi(films, lambda i: i.cast[: ayarlar.OYUNCU_BILLING])
    if yonetmen is None and oyuncu is None:
        return None
    return Kisiler(yonetmen=yonetmen, oyuncu=oyuncu)
