"""OG (link önizleme) görseli: Pillow, 1200x630, ağ yok."""

import hashlib
import io

import pytest
from PIL import Image

from app import og
from app.stats import compute
from tests.stats_helpers import entry, film, year_data
from tests.test_api import client  # noqa: F401  (fixture)


def _stats(n=14, username="x"):
    fs = [
        film(
            f"f{i}", poster_path=f"/f{i}.jpg", tmdb_id=1000 + i, poster_dominant="#aa3333",
            poster_hue=(i * 25) % 360, poster_lightness=0.3 + i * 0.02, poster_saturation=0.6,
            poster_gray=False, runtime=120,
        )
        for i in range(n)
    ]  # fmt: skip
    d = year_data([entry(f, f"2026-03-{i + 1:02d}") for i, f in enumerate(fs)])
    return compute(d.model_copy(update={"username": username}))


def _boyut(png: bytes):
    im = Image.open(io.BytesIO(png))
    return im.format, im.size


FONT_SHA256 = {
    "BricolageGrotesque-SemiBold.ttf": (
        "dff66d5af76d1066c64bfac4f277c4fcfe8ee480c5c94d76c53a60164fcc5774"
    ),
    "BricolageGrotesque-ExtraBold.ttf": (
        "66d3137ecbaf1e2efd33eb74bb3dd8bbaedf6c6e3567da2113ec08dff66449eb"
    ),
}


def test_fonts_are_the_pinned_static_bricolage_files():
    for ad, sha in FONT_SHA256.items():
        assert hashlib.sha256((og.FONT_DIR / ad).read_bytes()).hexdigest() == sha
    assert (og.FONT_DIR / "OFL-BricolageGrotesque.txt").is_file()
    # eski yazı tipleri servisten çıktı
    kalan = {p.name for p in og.FONT_DIR.iterdir()}
    assert not any("Cormorant" in a or "Hanken" in a for a in kalan)


def test_static_fonts_need_no_variation_axes():
    for agirlik in (600, 800):
        f = og.yazi_tipi(40, agirlik)
        with pytest.raises(OSError):  # değişken font değil: eksen ayarı yok
            f.get_variation_axes()


def test_kart_is_1200x630_png_in_both_languages():
    st = _stats()
    en = og.kart(st, "en")
    tr = og.kart(st, "tr")
    assert _boyut(en) == ("PNG", (1200, 630)) and _boyut(tr) == ("PNG", (1200, 630))
    assert en != tr  # etiketler dile göre


def test_kart_background_is_user_palette_and_band_is_edge_to_edge():
    st = _stats()
    assert st.yilin_paleti is not None
    im = Image.open(io.BytesIO(og.kart(st, "en"))).convert("RGB")
    zemin = tuple(int(st.yilin_paleti.colors[0].hex[i : i + 2], 16) for i in (1, 3, 5))
    assert im.getpixel((og.OG_W - 5, 20)) == zemin
    # şerit kenardan kenara: ilk/son sütun ve alt satır dolu (zemin rengi değil, mozaik rengi)
    for x in (0, og.OG_W - 1):
        assert im.getpixel((x, og.OG_H - 1)) == (170, 51, 51)  # test filmlerinin baskın rengi
    assert im.getpixel((0, og.SERIT_Y)) == (170, 51, 51)


def test_kart_text_contrast_follows_theme_rules():
    from app.tema import BUYUK_ESIK, KUCUK_ESIK, kontrast, tema_kur

    st = _stats()
    palet = og.palet_renkleri(st)
    t = tema_kur(palet[0], palet)
    assert kontrast(t.on, t.zemin) >= KUCUK_ESIK
    assert kontrast(t.ikincil, t.zemin) >= KUCUK_ESIK
    assert kontrast(t.vurgu, t.zemin) >= BUYUK_ESIK


def test_kart_without_palette_falls_back_to_cream_theme():
    st = _stats(n=3)  # < PALET_MIN_FILM: palet yok
    assert st.yilin_paleti is None
    im = Image.open(io.BytesIO(og.kart(st, "en"))).convert("RGB")
    assert im.getpixel((og.OG_W - 5, 20)) == (0xF6, 0xF3, 0xEC)


def test_kart_makes_no_network_or_file_reads_beyond_fonts(monkeypatch):
    import socket

    def yasak(*a, **k):
        raise AssertionError("OG çizimi ağ kullanmamalı")

    monkeypatch.setattr(socket.socket, "connect", yasak)
    assert _boyut(og.kart(_stats(), "tr"))[1] == (1200, 630)


def test_long_username_shrinks_to_fit():
    uzun = "a" * 40
    boyut = og.sigdir(uzun, 800, 104, og.OG_W - 2 * og.PAD)
    assert boyut < 104
    assert og.yazi_tipi(boyut, 800).getlength(uzun) <= og.OG_W - 2 * og.PAD
    assert _boyut(og.kart(_stats(username=uzun), "en"))[1] == (1200, 630)


def test_serit_secimi_even_spread():
    assert og.serit_secimi(0, 12) == []
    assert og.serit_secimi(5, 12) == [0, 1, 2, 3, 4]
    s = og.serit_secimi(100, 12)
    assert len(s) == 12 and s[0] == 0 and s[-1] == 99 and s == sorted(set(s))


def test_sayilar_pick_first_three_available():
    st = _stats()
    etiketler = [a for _, a in og.sayilar(st)]
    assert etiketler[0] == "films" and len(etiketler) <= 3


def test_varsayilan_is_valid_png_per_language():
    assert _boyut(og.varsayilan("en")) == ("PNG", (1200, 630))
    assert og.varsayilan("en") != og.varsayilan("tr")


# --- uç ---
def _veri_olustur(client, kullanici="ogkullanici"):  # noqa: F811
    from app.main import app

    r = client.post("/imports/scrape", json={"username": kullanici, "year": 2026}).json()
    while app.state.worker.run_once():
        pass
    return r


def test_og_profile_endpoint_cache_and_invalidation(client):  # noqa: F811
    from app.main import _og_cache

    r = _veri_olustur(client)
    a = client.get("/og/profiles/ogkullanici/2026.png")
    assert a.status_code == 200 and a.headers["content-type"] == "image/png"
    assert _boyut(a.content) == ("PNG", (1200, 630))
    assert "max-age" in a.headers["cache-control"]
    assert _og_cache.get(("u", "ogkullanici", 2026, "en"), r["id"]) == a.content
    assert _og_cache.get(("u", "ogkullanici", 2026, "en"), "baska-import") is None
    b = client.get(
        "/og/profiles/ogkullanici/2026.png", headers={"If-None-Match": a.headers["etag"]}
    )
    assert b.status_code == 304
    tr = client.get("/og/profiles/ogkullanici/2026.png?dil=tr")
    assert tr.status_code == 200 and tr.content != a.content
    assert _og_cache.get(("u", "ogkullanici", 2026, "tr"), r["id"]) == tr.content


def test_og_without_data_returns_generic_image(client):  # noqa: F811
    d = client.get("/og/default.png")
    assert d.status_code == 200 and _boyut(d.content) == ("PNG", (1200, 630))
    yok = client.get("/og/profiles/kimsekimse/2026.png")
    assert yok.status_code == 200 and yok.content == d.content
    zyok = client.get("/og/snapshots/yokyokyokyokyok/2026.png")
    assert zyok.status_code == 200 and zyok.content == d.content
    assert "max-age=86400" in yok.headers["cache-control"]


def test_og_cors_for_finalcut_origin(client):  # noqa: F811
    r = client.get("/og/default.png", headers={"Origin": "https://finalcut.gokturkfulser.com"})
    assert r.headers["access-control-allow-origin"] == "*"  # herkese açık görsel: sabit *


def test_og_disk_cache_temizlik_ve_silme(tmp_path):
    from app.og_cache import OgDiskCache

    c = OgDiskCache(tmp_path, max_files=3)
    for i in range(6):
        c.put(("z", f"s{i}", 2026, "en"), "imp", b"png%d" % i)
    assert c.prune() == 3 and c.count() == 3
    c.put(("z", "x", 2026, "en"), "i1", b"a")
    c.put(("z", "x", 2026, "en"), "i2", b"b")  # yeni import eskisini değiştirir
    assert (
        c.get(("z", "x", 2026, "en"), "i1") is None and c.get(("z", "x", 2026, "en"), "i2") == b"b"
    )
    c.delete_snapshot("x")
    assert c.get(("z", "x", 2026, "en"), "i2") is None
