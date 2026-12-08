"""Link önizleme (Open Graph) görseli: 1200x630 PNG, Pillow ile.

Story'nin dili: kullanıcı paletinden zemin (`app/tema.py`, finalcut `tema.ts` ile aynı kurallar),
dev rakamlar, altta kenardan kenara spektrum şeridi, köşede Final Cut. Kart/kenarlık yok.
Etiketler dile göre sabittir ve bu dosyadaki küçük sözlüktedir (arayüz sözlüğü istemcidedir).
Yazı tipi: Bricolage Grotesque, STATİK 600/800 örnekleri `app/fonts/` altında (OFL; README
"Yazı tipleri": nasıl elde edildiği). Değişken eksen kullanılmaz.
Yalnızca bağlantının zaten gösterdiği bilgi çizilir (kullanıcı adı, yıl, sayılar, renkler).
"""

from __future__ import annotations

import io
from functools import lru_cache
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

from app.stats.modeller import Stats
from app.tema import KREM, MUREKKEP, ORNEK_PALET, Tema, hex_rgb, tema_kur

OG_W, OG_H = 1200, 630
FONT_DIR = Path(__file__).parent / "fonts"
FONT_DOSYALARI = {
    600: "BricolageGrotesque-SemiBold.ttf",
    800: "BricolageGrotesque-ExtraBold.ttf",
}

PAD = 64
SERIT_Y = 500  # şerit SERIT_Y..OG_H, kenardan kenara
SERIT_N = 40  # 40 x 30 px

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
VARSAYILAN_TEMA = Tema(zemin=KREM, on=MUREKKEP, ikincil="#4a453d", vurgu="#b4532a")


@lru_cache(maxsize=16)
def yazi_tipi(boyut: int, agirlik: int = 800) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(str(FONT_DIR / FONT_DOSYALARI[agirlik]), boyut)


def sigdir(metin: str, agirlik: int, baslangic: int, en_fazla: int, alt: int = 32) -> int:
    """Metin `en_fazla` piksele sığana dek yazı boyutunu küçültür; sığan boyutu döndürür."""
    boyut = baslangic
    while boyut > alt and yazi_tipi(boyut, agirlik).getlength(metin) > en_fazla:
        boyut -= 2
    return boyut


def serit_secimi(n_film: int, n_yuva: int) -> list[int]:
    """Renge göre sıralı listeden `n_yuva` öğeyi eşit aralıkla seçer (renk akışı korunur)."""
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


def palet_renkleri(st: Stats) -> list[str]:
    return [c.hex for c in st.yilin_paleti.colors] if st.yilin_paleti else []


def serit_renkleri(st: Stats) -> list[str]:
    """Spektrum: mozaiğin (tonda sıralı) renkleri; yoksa palet; o da yoksa örnek palet."""
    if st.poster_mozaik:
        renkli = [f.color for f in st.poster_mozaik.films if f.color]
        if renkli:
            return [renkli[k] for k in serit_secimi(len(renkli), SERIT_N)]
    return palet_renkleri(st) or list(ORNEK_PALET)


def _serit_ciz(im: Image.Image, renkler: list[str]) -> None:
    d = ImageDraw.Draw(im)
    n = len(renkler)
    for i, c in enumerate(renkler):
        x0, x1 = round(i * OG_W / n), round((i + 1) * OG_W / n)
        d.rectangle((x0, SERIT_Y, x1 - 1, OG_H), fill=hex_rgb(c))


def _ust_satir(d: ImageDraw.ImageDraw, tema: Tema) -> None:
    d.text((PAD, 86), "Final Cut", font=yazi_tipi(44, 800), fill=tema.on, anchor="ls")
    d.text((OG_W - PAD, 82), ALAN_ADI, font=yazi_tipi(24, 600), fill=tema.ikincil, anchor="rs")


def kart(st: Stats, dil: str) -> bytes:
    """Kullanıcı/yıl kartı (ağ yok; yalnızca stats'taki renkler)."""
    e = ETIKET["tr" if dil == "tr" else "en"]
    palet = palet_renkleri(st)
    tema = tema_kur(palet[0], palet) if palet else VARSAYILAN_TEMA
    im = Image.new("RGB", (OG_W, OG_H), hex_rgb(tema.zemin))
    d = ImageDraw.Draw(im)
    _ust_satir(d, tema)

    d.text(
        (PAD, 148),
        e["kicker"].format(year=st.year),
        font=yazi_tipi(26, 600),
        fill=tema.ikincil,
        anchor="ls",
    )
    ad = st.username or e["zip"]
    boyut = sigdir(ad, 800, 104, OG_W - 2 * PAD)
    d.text((PAD, 148 + 18 + boyut * 0.8), ad, font=yazi_tipi(boyut, 800), fill=tema.on, anchor="ls")

    kolon = (OG_W - 2 * PAD) // 3
    veri = sayilar(st)
    deger_boyut = min(sigdir(v, 800, 124, kolon - 28, alt=48) for v, _ in veri)
    for i, (deger, anahtar) in enumerate(veri):
        x = PAD + i * kolon
        d.text((x, 408), deger, font=yazi_tipi(deger_boyut, 800), fill=tema.vurgu, anchor="ls")
        d.text((x, 452), e[anahtar], font=yazi_tipi(28, 600), fill=tema.ikincil, anchor="ls")
    _serit_ciz(im, serit_renkleri(st))
    return _png(im)


@lru_cache(maxsize=2)
def varsayilan(dil: str) -> bytes:
    """Veri yokken genel Final Cut görseli: krem zemin, açılış sayfasının 5 renkli bandı."""
    e = ETIKET["tr" if dil == "tr" else "en"]
    tema = VARSAYILAN_TEMA
    im = Image.new("RGB", (OG_W, OG_H), hex_rgb(tema.zemin))
    d = ImageDraw.Draw(im)
    d.text((PAD, 250), "Final Cut", font=yazi_tipi(160, 800), fill=tema.on, anchor="ls")
    boyut = sigdir(e["tagline"], 600, 36, OG_W - 2 * PAD)
    d.text((PAD, 322), e["tagline"], font=yazi_tipi(boyut, 600), fill=tema.ikincil, anchor="ls")
    d.text((PAD, 400), ALAN_ADI, font=yazi_tipi(28, 600), fill=tema.ikincil, anchor="ls")
    _serit_ciz(im, list(ORNEK_PALET))
    return _png(im)
