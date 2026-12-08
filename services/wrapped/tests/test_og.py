"""OG (link önizleme) görseli: Pillow, 1200x630, ağ yok."""

import io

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


def test_kart_is_1200x630_png_in_both_languages():
    st = _stats()
    en = og.kart(st, "en", lambda _id: None)
    tr = og.kart(st, "tr", lambda _id: None)
    assert _boyut(en) == ("PNG", (1200, 630)) and _boyut(tr) == ("PNG", (1200, 630))
    assert en != tr  # etiketler dile göre


def test_kart_uses_cached_posters_and_falls_back_to_swatches(tmp_path):
    st = _stats()
    p = tmp_path / "p.jpg"
    Image.new("RGB", (185, 278), (250, 0, 250)).save(p, "JPEG")
    with_poster = Image.open(io.BytesIO(og.kart(st, "en", lambda _id: p))).convert("RGB")
    swatch = Image.open(io.BytesIO(og.kart(st, "en", lambda _id: None))).convert("RGB")
    # şeridin ilk hücresi: poster dosyası magenta, yedek renk baskın renk (#aa3333)
    r1, g1, b1 = with_poster.getpixel((50, og.SERIT_Y + 75))
    r2, g2, b2 = swatch.getpixel((50, og.SERIT_Y + 75))
    assert r1 > 200 and b1 > 200 and g1 < 60
    assert (r2, g2, b2) == (170, 51, 51)


def test_kart_survives_corrupt_poster_file(tmp_path):
    bad = tmp_path / "bad.jpg"
    bad.write_bytes(b"not an image")
    assert _boyut(og.kart(_stats(), "en", lambda _id: bad)) == ("PNG", (1200, 630))


def test_long_username_shrinks_to_fit():
    uzun = "a" * 40
    boyut = og.sigdir(uzun, "Cormorant", 500, 132, og.OG_W - 2 * og.PAD)
    assert boyut < 132
    assert og.yazi_tipi("Cormorant", boyut, 500).getlength(uzun) <= og.OG_W - 2 * og.PAD
    assert _boyut(og.kart(_stats(username=uzun), "en", lambda _id: None))[1] == (1200, 630)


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
    import_id, png = _og_cache[("u", "ogkullanici", 2026, "en")]
    assert import_id == r["id"] and png == a.content
    b = client.get(
        "/og/profiles/ogkullanici/2026.png", headers={"If-None-Match": a.headers["etag"]}
    )
    assert b.status_code == 304
    tr = client.get("/og/profiles/ogkullanici/2026.png?dil=tr")
    assert tr.status_code == 200 and tr.content != a.content
    assert ("u", "ogkullanici", 2026, "tr") in _og_cache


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
    assert r.headers["access-control-allow-origin"] == "https://finalcut.gokturkfulser.com"
