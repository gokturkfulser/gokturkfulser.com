"""kisa_filmler: kısa film (runtime < KISA_ESIK_DK) bulgusu.

Sayı ve dakika, toplam_sure ile aynı kuralla kayıt başınadır (rewatch dahil). Runtime'ı bilinmeyen
kayıtlar kısa sayılmaz (`excluded.no_runtime`) ve dakikaya girmez. Seri taraması ise runtime'ı
bilinmeyen kayıtlar DAHİL tüm kayıtlarda yapılır (yalnızca bilinen uzun film seri sayılmaz):
başlık öneki ("X: ..." ya da "X - ...") en az KISA_SERI_MIN_KAYIT farklı filmde geçiyorsa seridir.
`series` en büyük, `second_series` ikinci seri (eşitlikte ad). `unknown_episodes`: serilerdeki
runtime'ı bilinmeyen bölüm sayısı (dakikaya girmez).
Bulgu: kısa kayıt >= KISA_MIN_FILM ya da en az bir seri varsa; yoksa None.
"""

from __future__ import annotations

import re

from app.schemas import YearData
from app.stats import ayarlar
from app.stats._ortak import sure_turu
from app.stats.modeller import KisaFilmler, KisaSeri

_ONEK = re.compile(r"^(.+?)\s*(?::|\s[-–—])\s+\S")


def onek(baslik: str) -> str | None:
    m = _ONEK.match(baslik.strip())
    return m.group(1).strip() if m else None


def _seriler(data: YearData) -> list[tuple[str, set[str], int]]:
    gruplar: dict[str, tuple[str, set[str], set[str]]] = {}
    for d in data.diary:
        if sure_turu(d.film) == "long":
            continue
        o = onek(d.film.title)
        if not o:
            continue
        ad, slugs, bilinmeyen = gruplar.setdefault(o.casefold(), (o, set(), set()))
        slugs.add(d.film.slug)
        if sure_turu(d.film) == "unknown":
            bilinmeyen.add(d.film.slug)
    return sorted(
        (
            (ad, slugs, len(bil))
            for ad, slugs, bil in gruplar.values()
            if len(slugs) >= ayarlar.KISA_SERI_MIN_KAYIT
        ),
        key=lambda x: (-len(x[1]), x[0].casefold()),
    )


def hesapla(data: YearData) -> KisaFilmler | None:
    kisa = [d for d in data.diary if sure_turu(d.film) == "short"]
    seriler = _seriler(data)
    if len(kisa) < ayarlar.KISA_MIN_FILM and not seriler:
        return None
    return KisaFilmler(
        count=len(kisa),
        minutes=sum(d.film.runtime or 0 for d in kisa),
        series=KisaSeri(name=seriler[0][0], count=len(seriler[0][1])) if seriler else None,
        second_series=(
            KisaSeri(name=seriler[1][0], count=len(seriler[1][1])) if len(seriler) > 1 else None
        ),
        unknown_episodes=sum(s[2] for s in seriler[:2]),
        excluded={"no_runtime": sum(1 for d in data.diary if sure_turu(d.film) == "unknown")},
    )
