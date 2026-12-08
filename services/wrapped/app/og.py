"""Link önizleme (Open Graph) görseli: 1200x630 PNG, Pillow ile.

Özet kartının yatay hâli: Final Cut, kullanıcı adı, üç sayı, mozaikten poster şeridi. Etiketler
dile göre sabittir ve bu dosyadaki küçük sözlüktedir (arayüz sözlüğü istemcidedir).
Yazı tipleri `app/fonts/` altında OFL lisansıyla (Cormorant, Hanken Grotesk; site/DESIGN.md).
Yalnızca bağlantının zaten gösterdiği bilgi çizilir (kullanıcı adı, yıl, sayılar, posterler).
"""

from __future__ import annotations

import io
from collections.abc import Callable
from functools import lru_cache
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

from app.stats.modeller import Stats

OG_W, OG_H = 1200, 630
FONT_DIR = Path(__file__).parent / "fonts"

ARKA = (11, 12, 14)
METIN = (236, 232, 225)
SOLUK = (201, 195, 184)
TURKUAZ = (79, 209, 217)

PAD = 64
SERIT_Y = 480
SERIT_N = 12  # 12 x 100 px = 1200 px, poster 100x150

ETIKET = {
    "en": {
        "kicker": "{year} IN FILM",
        "zip": "A year in film",
        "films": "films",
        "hours": "hours",
        "countries": "countries",
        "streak": "day streak",
        "tagline": "Your Letterboxd year, cut to a story.",
    },
    "tr": {
        "kicker": "{year} SİNEMA YILI",
        "zip": "Bir sinema yılı",
        "films": "film",
        "hours": "saat",
        "countries": "ülke",
        "streak": "günlük seri",
        "tagline": "Letterboxd yılın, bir hikâye olarak.",
    },
}
ALAN_ADI = "finalcut.gokturkfulser.com"
# Genel görselin şeridi (posterler yokken ve varsayılan kartta): sinematik, doygunluğu düşük tonlar.
VARSAYILAN_SERIT = [
    "#562d1c", "#7a3b22", "#a8561f", "#c98b2f", "#e9d28b", "#7c8a45",
    "#2f6b5e", "#1a5375", "#19335e", "#3c3470", "#6a3b5c", "#3a3a3d",
]  # fmt: skip


@lru_cache(maxsize=16)
def yazi_tipi(aile: str, boyut: int, agirlik: int) -> ImageFont.FreeTypeFont:
    f = ImageFont.truetype(str(FONT_DIR / f"{aile}.ttf"), boyut)
    f.set_variation_by_axes([agirlik])
    return f


def sigdir(
    metin: str, aile: str, agirlik: int, baslangic: int, en_fazla: int, alt: int = 40
) -> int:
    """Metin `en_fazla` piksele sığana dek yazı boyutunu küçültür; sığan boyutu döndürür."""
    boyut = baslangic
    while boyut > alt and yazi_tipi(aile, boyut, agirlik).getlength(metin) > en_fazla:
        boyut -= 4
    return boyut


def serit_secimi(n_film: int, n_yuva: int) -> list[int]:
    """Renge göre sıralı listeden `n_yuva` filmi eşit aralıkla seçer (renk akışı korunur)."""
    if n_film <= 0:
        return []
    if n_film <= n_yuva:
        return list(range(n_film))
    return [round(i * (n_film - 1) / (n_yuva - 1)) for i in range(n_yuva)]


def sayilar(st: Stats) -> list[tuple[str, str]]:
    """(değer, etiket anahtarı): olan ilk üç sayı."""
    adaylar: list[tuple[str, str]] = [(f"{st.unique_films:,}", "films")]
    if st.toplam_sure:
        adaylar.append((f"{st.toplam_sure.hours:,}", "hours"))
    if st.ulkeler:
        adaylar.append((str(st.ulkeler.country_count), "countries"))
    if st.en_uzun_seri:
        adaylar.append((str(st.en_uzun_seri.days), "streak"))
    return adaylar[:3]


def _png(im: Image.Image) -> bytes:
    buf = io.BytesIO()
    im.save(buf, "PNG", optimize=True)
    return buf.getvalue()


def _hex_rgb(h: str | None) -> tuple[int, int, int]:
    if not h or not h.startswith("#") or len(h) != 7:
        return (40, 40, 44)
    return int(h[1:3], 16), int(h[3:5], 16), int(h[5:7], 16)


def _serit_ciz(im: Image.Image, hucreler: list[Image.Image | tuple[int, int, int]]) -> None:
    w = OG_W // SERIT_N
    h = OG_H - SERIT_Y
    for i, c in enumerate(hucreler[:SERIT_N]):
        x = i * w
        if isinstance(c, tuple):
            im.paste(Image.new("RGB", (w, h), c), (x, SERIT_Y))
        else:
            im.paste(c.convert("RGB").resize((w, h), Image.Resampling.LANCZOS), (x, SERIT_Y))


def kart(
    st: Stats,
    dil: str,
    poster_dosyasi: Callable[[int], Path | None],
) -> bytes:
    """Kullanıcı/yıl kartı. `poster_dosyasi(tmdb_id)`: cache'teki dosya ya da None (ağ yok)."""
    e = ETIKET["tr" if dil == "tr" else "en"]
    im = Image.new("RGB", (OG_W, OG_H), ARKA)
    d = ImageDraw.Draw(im)

    d.text((PAD, 40), "Final Cut", font=yazi_tipi("Cormorant", 56, 500), fill=METIN)
    alan = yazi_tipi("HankenGrotesk", 24, 600)
    d.text((OG_W - PAD, 56), ALAN_ADI, font=alan, fill=SOLUK, anchor="ra")

    d.text(
        (PAD, 128),
        e["kicker"].format(year=st.year),
        font=yazi_tipi("HankenGrotesk", 26, 600),
        fill=TURKUAZ,
    )
    ad = st.username or e["zip"]
    boyut = sigdir(ad, "Cormorant", 500, 132, OG_W - 2 * PAD)
    d.text((PAD, 160), ad, font=yazi_tipi("Cormorant", boyut, 500), fill=METIN)

    kolon = (OG_W - 2 * PAD) // 3
    for i, (deger, anahtar) in enumerate(sayilar(st)):
        x = PAD + i * kolon
        d.text((x, 292), deger, font=yazi_tipi("Cormorant", 104, 500), fill=TURKUAZ)
        d.text((x, 438), e[anahtar], font=yazi_tipi("HankenGrotesk", 26, 600), fill=SOLUK)

    hucreler: list[Image.Image | tuple[int, int, int]] = []
    if st.poster_mozaik:
        filmler = [f for f in st.poster_mozaik.films if f.poster_id]
        for k in serit_secimi(len(filmler), SERIT_N):
            f = filmler[k]
            dosya = poster_dosyasi(f.poster_id or 0)
            if dosya is not None:
                try:
                    with Image.open(dosya) as p:
                        p.load()
                        hucreler.append(p.copy())
                    continue
                except OSError:
                    pass
            hucreler.append(_hex_rgb(f.color))
    if not hucreler:
        hucreler = [_hex_rgb(c) for c in VARSAYILAN_SERIT]
    _serit_ciz(im, hucreler)
    return _png(im)


@lru_cache(maxsize=2)
def varsayilan(dil: str) -> bytes:
    """Veri yokken genel Final Cut görseli."""
    e = ETIKET["tr" if dil == "tr" else "en"]
    im = Image.new("RGB", (OG_W, OG_H), ARKA)
    d = ImageDraw.Draw(im)
    d.text((PAD, 120), "Final Cut", font=yazi_tipi("Cormorant", 170, 500), fill=METIN)
    d.text((PAD, 330), e["tagline"], font=yazi_tipi("HankenGrotesk", 36, 600), fill=TURKUAZ)
    d.text((PAD, 400), ALAN_ADI, font=yazi_tipi("HankenGrotesk", 26, 600), fill=SOLUK)
    _serit_ciz(im, [_hex_rgb(c) for c in VARSAYILAN_SERIT])
    return _png(im)
