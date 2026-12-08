"""Renk teması: `finalcut/src/tema.ts`'in OG için gereken kısmının Python karşılığı.

Zemin = kullanıcı paletinden bir renk; ön plan = paletteki zeminle kontrastı en yüksek renk.
Küçük metin >= 4.5:1, >= 24 px metin >= 3:1. Yetmezse en iyi adayın HSL açıklığı kaydırılır
(ton/doygunluk korunur); o da yetmezse krem/mürekkep. Davranış tema.ts ile aynı tutulur.
"""

from __future__ import annotations

import colorsys
from dataclasses import dataclass

KREM = "#f6f3ec"
MUREKKEP = "#141210"
KUCUK_ESIK = 4.5
BUYUK_ESIK = 3.0
# Açılış sayfası / palet olmayan kullanıcılar için örnek palet (tema.ts ORNEK_PALET)
ORNEK_PALET = ["#b4532a", "#e0a73a", "#4d8a7a", "#2a4f6e", "#7a3d5c"]


@dataclass(frozen=True)
class Tema:
    zemin: str
    on: str
    ikincil: str
    vurgu: str


def hex_rgb(h: str) -> tuple[int, int, int]:
    h = h.lstrip("#")
    return int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)


def rgb_hex(r: float, g: float, b: float) -> str:
    return "#{:02x}{:02x}{:02x}".format(*(max(0, min(255, round(c))) for c in (r, g, b)))


def _dogrusal(c: int) -> float:
    x = c / 255
    return x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4


def aydinlik(h: str) -> float:
    r, g, b = hex_rgb(h)
    return 0.2126 * _dogrusal(r) + 0.7152 * _dogrusal(g) + 0.0722 * _dogrusal(b)


def kontrast(a: str, b: str) -> float:
    la, lb = aydinlik(a), aydinlik(b)
    return (max(la, lb) + 0.05) / (min(la, lb) + 0.05)


def hex_hsl(h: str) -> tuple[float, float, float]:
    r, g, b = (c / 255 for c in hex_rgb(h))
    hh, ll, ss = colorsys.rgb_to_hls(r, g, b)
    return hh * 360, ss, ll


def hsl_hex(h: float, s: float, ll: float) -> str:
    r, g, b = colorsys.hls_to_rgb((h % 360) / 360, ll, s)
    return rgb_hex(r * 255, g * 255, b * 255)


def acikligi_kaydir(renk: str, zemin: str, esik: float) -> str | None:
    h, s, l0 = hex_hsl(renk)
    aciga = aydinlik(zemin) < 0.4
    for i in range(41):
        ll = min(1.0, l0 + i * 0.025) if aciga else max(0.0, l0 - i * 0.025)
        aday = hsl_hex(h, s, ll)
        if kontrast(aday, zemin) >= esik:
            return aday
    return None


def on_plan_sec(zemin: str, palet: list[str], esik: float = KUCUK_ESIK) -> str:
    adaylar = [c for c in palet if c.lower() != zemin.lower()]
    sirali = sorted(adaylar, key=lambda c: (-kontrast(c, zemin), c))
    if sirali:
        en = sirali[0]
        if kontrast(en, zemin) >= esik:
            return en.lower()
        kay = acikligi_kaydir(en, zemin, esik)
        if kay:
            return kay
    return KREM if kontrast(KREM, zemin) >= kontrast(MUREKKEP, zemin) else MUREKKEP


def karistir(a: str, b: str, oran: float) -> str:
    x, y = hex_rgb(a), hex_rgb(b)
    return rgb_hex(*(x[i] + (y[i] - x[i]) * oran for i in range(3)))


def tema_kur(zemin: str, palet: list[str]) -> Tema:
    on = on_plan_sec(zemin, palet)
    ikincil = on
    for oran in (0.3, 0.2, 0.1):
        aday = karistir(on, zemin, oran)
        if kontrast(aday, zemin) >= KUCUK_ESIK:
            ikincil = aday
            break
    vurgular = sorted(
        (c for c in palet if kontrast(c, zemin) >= BUYUK_ESIK and c.lower() != zemin.lower()),
        key=lambda c: (-hex_hsl(c)[1], c),
    )
    return Tema(zemin.lower(), on, ikincil, vurgular[0].lower() if vurgular else on)
