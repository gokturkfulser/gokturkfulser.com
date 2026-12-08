"""yilin_paleti: yılın 5 rengi (film başına tek oy = baskın poster rengi).

Algoritma ve eşikler `ayarlar.py` "yilin_paleti". Oy vermeyenler: baskın rengi gri olanlar
(`gray_films`) ve posteri/rengi olmayanlar (`without_color`).
"""

from __future__ import annotations

from collections import defaultdict

from app.schemas import FilmInfo, YearData
from app.stats import ayarlar, renk_adi
from app.stats._ortak import filmler, ref
from app.stats.modeller import PaletRenk, YilinPaleti
from app.stats.poster_mozaik import gri_mi


def _rgb(hex_: str) -> tuple[int, int, int]:
    return int(hex_[1:3], 16), int(hex_[3:5], 16), int(hex_[5:7], 16)


def hesapla(data: YearData) -> YilinPaleti | None:
    infos = [o.film for o in filmler(data)]
    renksiz = sum(1 for f in infos if not f.poster_dominant)
    gri = sum(1 for f in infos if f.poster_dominant and gri_mi(f))
    kovalar: dict[tuple[int, int], list[FilmInfo]] = defaultdict(list)
    for f in infos:
        if not f.poster_dominant or gri_mi(f):
            continue
        ton = int((f.poster_hue or 0) // ayarlar.PALET_TON_DILIMI)
        bant = int((f.poster_lightness or 0) >= ayarlar.PALET_ACIKLIK_BANDI)
        kovalar[(ton, bant)].append(f)
    voters = sum(len(v) for v in kovalar.values())
    if voters < ayarlar.PALET_MIN_FILM:
        return None
    ilk = sorted(kovalar.items(), key=lambda kv: (-len(kv[1]), kv[0]))[: ayarlar.PALET_RENK]
    renkler: list[PaletRenk] = []
    for _anahtar, uyeler in ilk:
        rgbler = [_rgb(f.poster_dominant or "#000000") for f in uyeler]
        ort = tuple(sum(c[i] for c in rgbler) / len(rgbler) for i in range(3))
        ornek = min(
            uyeler,
            key=lambda f: (
                sum(
                    (a - b) ** 2
                    for a, b in zip(_rgb(f.poster_dominant or "#000000"), ort, strict=True)
                ),
                f.slug,
            ),
        )
        hex_ = "#{:02x}{:02x}{:02x}".format(*(round(c) for c in ort))
        renkler.append(
            PaletRenk(
                hex=hex_,
                name="",  # aşağıda palet bütününe göre adlandırılır
                films=len(uyeler),
                example=ref(ornek),
            )
        )
    if len(renkler) < ayarlar.PALET_MIN_RENK:
        return None
    for r, ad in zip(renkler, renk_adi.adlandir([r.hex for r in renkler]), strict=True):
        r.name = ad
    return YilinPaleti(colors=renkler, voters=voters, gray_films=gri, without_color=renksiz)
