"""ag: yılın yönetmen/oyuncu ağı (düğüm = kişi, kenar = ortak film).

Kurallar ve eşikler `ayarlar.py` "ag". Bağlı düğüm AG_MIN_DUGUM altındaysa None.
"""

from __future__ import annotations

from collections import defaultdict
from itertools import combinations

from app.schemas import YearData
from app.stats import ayarlar
from app.stats._ortak import filmler
from app.stats.modeller import Ag, AgDugum, AgKenar


def hesapla(data: YearData) -> Ag | None:
    kisi_film: dict[str, set[str]] = defaultdict(set)
    yonetmen: dict[str, set[str]] = defaultdict(set)
    for o in filmler(data):
        for n in dict.fromkeys(o.film.directors):
            yonetmen[n].add(o.film.slug)
        for n in dict.fromkeys(o.film.cast[: ayarlar.OYUNCU_BILLING]):
            kisi_film[n].add(o.film.slug)
    rol: dict[str, str] = {}
    havuz: dict[str, set[str]] = {}
    for n, fs in yonetmen.items():
        if len(fs) >= ayarlar.AG_YONETMEN_MIN_FILM:
            rol[n], havuz[n] = "director", set(fs) | kisi_film.get(n, set())
    for n, fs in kisi_film.items():
        if n not in havuz and len(fs) >= ayarlar.AG_OYUNCU_MIN_FILM:
            rol[n], havuz[n] = "actor", set(fs)

    def kenarlar(adlar: set[str]) -> dict[tuple[str, str], int]:
        # film -> o filmdeki havuz üyeleri (yönetmen ya da billing oyuncu olarak)
        filmde: dict[str, set[str]] = defaultdict(set)
        for n in adlar:
            for slug in havuz[n]:
                filmde[slug].add(n)
        out: dict[tuple[str, str], int] = defaultdict(int)
        for uyeler in filmde.values():
            for a, b in combinations(sorted(uyeler), 2):
                out[(a, b)] += 1
        return out

    tam = kenarlar(set(havuz))
    derece: dict[str, int] = defaultdict(int)
    for a, b in tam:
        derece[a] += 1
        derece[b] += 1
    secilen = set(
        sorted(derece, key=lambda n: (-derece[n], -len(havuz[n]), n))[: ayarlar.AG_MAX_DUGUM]
    )
    kenar = kenarlar(secilen)
    komsu: dict[str, int] = defaultdict(int)
    for a, b in kenar:
        komsu[a] += 1
        komsu[b] += 1
    if len(komsu) < ayarlar.AG_MIN_DUGUM:
        return None
    nodes = [
        AgDugum(id=n, role=rol[n], films=len(havuz[n]), degree=komsu[n])  # type: ignore[arg-type]
        for n in sorted(komsu, key=lambda n: (-komsu[n], -len(havuz[n]), n))
    ]
    edges = [AgKenar(a=a, b=b, films=w) for (a, b), w in sorted(kenar.items())]
    strongest = sorted(edges, key=lambda e: (-e.films, e.a, e.b))[: ayarlar.AG_EN_GUCLU]
    return Ag(nodes=nodes, edges=edges, strongest=strongest)
