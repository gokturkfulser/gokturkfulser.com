"""Renk adı: bir hex rengin `ayarlar.RENK_ADLARI` içindeki en yakın adlandırılmış rengi (saf).

Uzaklık CIE Lab (D65) uzayında Öklid; eşitlikte liste sırası değil ANAHTAR sırası (deterministik).
"""

from __future__ import annotations

from functools import cache

from app.stats import ayarlar

_BEYAZ = (0.95047, 1.0, 1.08883)  # D65


def _dogrusal(c: float) -> float:
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def _f(t: float) -> float:
    return t ** (1 / 3) if t > 216 / 24389 else (24389 / 27 * t + 16) / 116


def lab(hex_: str) -> tuple[float, float, float]:
    """ "#rrggbb" -> (L, a, b)."""
    r, g, b = (_dogrusal(int(hex_[i : i + 2], 16) / 255) for i in (1, 3, 5))
    x = 0.4124564 * r + 0.3575761 * g + 0.1804375 * b
    y = 0.2126729 * r + 0.7151522 * g + 0.0721750 * b
    z = 0.0193339 * r + 0.1191920 * g + 0.9503041 * b
    fx, fy, fz = _f(x / _BEYAZ[0]), _f(y / _BEYAZ[1]), _f(z / _BEYAZ[2])
    return 116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)


@cache
def _liste() -> tuple[tuple[str, tuple[float, float, float]], ...]:
    return tuple((k, lab(h)) for k, h in sorted(ayarlar.RENK_ADLARI))  # anahtar sırası


def en_yakin(hex_: str) -> str:
    """En yakın renk anahtarı (ör. "#a8441f" -> "rust")."""
    L, a, b = lab(hex_.lower())
    best, best_d = "", float("inf")
    for key, (l2, a2, b2) in _liste():
        d = (L - l2) ** 2 + (a - a2) ** 2 + (b - b2) ** 2
        if d < best_d:  # kesin küçük: eşitlikte anahtar sırasında önceki kalır
            best, best_d = key, d
    return best


# İkinci en yakın ad, en yakınından en çok bu kadar (CIE Lab ΔE) uzaksa tercih edilir; aksi
# hâlde aynı ad kalır (arayüz son çare olarak "açık/koyu" ekler).
IKINCI_AD_FARKI = 14.0


def adlandir(hexler: list[str]) -> list[str]:
    """Palet renklerine mümkün olduğunca birbirinden farklı adlar (ilk renk en yakın adı alır).

    Ad önceki bir renge verildiyse sıradaki en yakın kullanılmamış ad denenir; o ad en yakının
    ΔE'sinden `IKINCI_AD_FARKI` fazla uzaksa ya da kullanılmamış ad kalmadıysa en yakın ad
    tekrar edilir.
    """
    kullanilan: set[str] = set()
    sonuc: list[str] = []
    for hex_ in hexler:
        L, a, b = lab(hex_.lower())
        sirali = sorted(
            (((L - l2) ** 2 + (a - a2) ** 2 + (b - b2) ** 2) ** 0.5, key)
            for key, (l2, a2, b2) in _liste()
        )
        en_d, en_ad = sirali[0]
        secilen = en_ad
        if en_ad in kullanilan:
            for d, key in sirali[1:]:
                if key in kullanilan:
                    continue
                if d - en_d <= IKINCI_AD_FARKI:
                    secilen = key
                break
        kullanilan.add(secilen)
        sonuc.append(secilen)
    return sonuc
