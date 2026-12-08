"""kisiler: yılın yönetmeni ve oyuncusu (ödül değil; kendi slaytı) + 2. ve 3. sıradakiler.

Kişi kimliği: TMDB kişi id'si varsa onunla gruplanır (aynı ad iki kişi olabilir); id'siz eski
veride ada düşer (aynı yıl içinde adı bilinen bir id'ye uyan id'siz kayıt o kişiye katılır).
En çok benzersiz film; eşitlikte ortalama puan (yüksek), sonra ad. En az ODUL_KISI_MIN_FILM
film (1. kişi için de 2. ve 3. için de). Oyuncu: yalnızca billing sırası ilk OYUNCU_BILLING.
"""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Callable

from app.schemas import FilmInfo, PersonRef, YearData
from app.stats import ayarlar
from app.stats._ortak import FilmOzeti, filmler, ref
from app.stats.modeller import Kisi, Kisiler, KisiOzet

# (kişi kimliği ya da None, ad, portresi var mı)
_Ref = tuple[int | None, str, bool]


def _yonetmenler(f: FilmInfo) -> list[_Ref]:
    if f.director_people:
        return [(p.id, p.name, p.has_portrait) for p in f.director_people]
    return [(None, n, False) for n in f.directors]


def _oyuncular(f: FilmInfo) -> list[_Ref]:
    kisiler: list[PersonRef] = f.cast_people[: ayarlar.OYUNCU_BILLING]
    if kisiler:
        return [(p.id, p.name, p.has_portrait) for p in kisiler]
    return [(None, n, False) for n in f.cast[: ayarlar.OYUNCU_BILLING]]


def _siralama(
    films: list[FilmOzeti], kisiler: Callable[[FilmInfo], list[_Ref]]
) -> list[tuple[str, int | None, bool, list[FilmOzeti]]]:
    """[(ad, kisi_id, portre, filmler)] en iyiden başlayarak."""
    # id'siz kayıtlar, aynı adlı TEK bir id biliniyorsa o id'ye katılır
    ad_id: dict[str, set[int]] = defaultdict(set)
    for f in films:
        for pid, ad, _p in kisiler(f.film):
            if pid is not None:
                ad_id[ad].add(pid)
    gruplar: dict[object, list[FilmOzeti]] = defaultdict(list)
    bilgi: dict[object, tuple[str, int | None, bool]] = {}
    for f in films:
        goruldu: set[object] = set()
        for pid, ad, portre in kisiler(f.film):
            if pid is None and len(ad_id.get(ad, ())) == 1:
                pid = next(iter(ad_id[ad]))
            anahtar: object = ("id", pid) if pid is not None else ("ad", ad)
            if anahtar in goruldu:  # film başına bir kez
                continue
            goruldu.add(anahtar)
            gruplar[anahtar].append(f)
            onceki = bilgi.get(anahtar)
            bilgi[anahtar] = (ad, pid, portre or (onceki[2] if onceki else False))

    def ort(fs: list[FilmOzeti]) -> float:
        r = [x.rating for x in fs if x.rating is not None]
        return sum(r) / len(r) if r else -1.0

    sirali = sorted(gruplar.items(), key=lambda kv: (-len(kv[1]), -ort(kv[1]), bilgi[kv[0]][0]))
    return [(bilgi[k][0], bilgi[k][1], bilgi[k][2], fs) for k, fs in sirali]


def _bolum(
    films: list[FilmOzeti], kisiler: Callable[[FilmInfo], list[_Ref]]
) -> tuple[Kisi | None, list[KisiOzet]]:
    uygun = [s for s in _siralama(films, kisiler) if len(s[3]) >= ayarlar.ODUL_KISI_MIN_FILM]
    if not uygun:
        return None, []
    ad, pid, portre, fs = uygun[0]
    rated = [x.rating for x in fs if x.rating is not None]
    ilk = Kisi(
        name=ad,
        films=len(fs),
        rated_films=len(rated),
        avg_rating=round(sum(rated) / len(rated), 2) if rated else None,
        film_refs=[ref(x.film) for x in sorted(fs, key=lambda x: (x.first_date, x.film.slug))],
        person_id=pid,
        has_portrait=portre and pid is not None,
    )
    diger = [
        KisiOzet(name=a, films=len(f), person_id=i, has_portrait=p and i is not None)
        for a, i, p, f in uygun[1:3]
    ]
    return ilk, diger


def hesapla(data: YearData) -> Kisiler | None:
    films = filmler(data)
    yonetmen, yonetmen_diger = _bolum(films, _yonetmenler)
    oyuncu, oyuncu_diger = _bolum(films, _oyuncular)
    if yonetmen is None and oyuncu is None:
        return None
    return Kisiler(
        yonetmen=yonetmen,
        oyuncu=oyuncu,
        yonetmen_diger=yonetmen_diger,
        oyuncu_diger=oyuncu_diger,
    )
