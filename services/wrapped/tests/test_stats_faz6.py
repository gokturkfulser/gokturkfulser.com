"""Faz 6 istatistikleri: renk adları, favoriler, jenerik (sentetik veri, ağ yok)."""

import datetime as dt

from app.stats import ayarlar, compute, favoriler, jenerik, renk_adi
from tests.stats_helpers import entry, film, year_data

# --- renk adı ---


def test_every_named_colour_is_nearest_to_itself():
    keys = [k for k, _ in ayarlar.RENK_ADLARI]
    assert len(keys) == len(set(keys)) >= 40
    assert len({h for _, h in ayarlar.RENK_ADLARI}) == len(keys)
    for key, hex_ in ayarlar.RENK_ADLARI:
        assert key.isascii() and key == key.lower() and key.isalpha()
        assert renk_adi.en_yakin(hex_) == key


def test_known_hex_maps_to_expected_name():
    cases = {
        "#a8441f": "rust",
        "#9d3d1c": "rust",
        "#e0cc7e": "straw",
        "#3a6f87": "harbour",
        "#111a2c": "midnight",
        "#6d6b30": "olive",
        "#000000": "black",
        "#ffffff": "white",
        "#cc2222": "red",
        "#1c2a50": "navy",
    }
    for hex_, name in cases.items():
        assert renk_adi.en_yakin(hex_) == name, hex_


def test_colour_name_is_deterministic_and_case_insensitive():
    assert renk_adi.en_yakin("#A8441F") == renk_adi.en_yakin("#a8441f")


# --- favoriler ---


def poster(slug, **kw):
    return film(slug, poster_path=f"/{slug}.jpg", tmdb_id=abs(hash(slug)) % 100000 + 1, **kw)


def test_favoriler_order_and_tie_breaks():
    es = [
        entry(poster("a"), "2026-03-01", rating=5.0),
        entry(poster("b", vote_average=5.0, vote_count=500), "2026-03-02", rating=4.5, liked=True),
        entry(poster("c", vote_average=8.0, vote_count=500), "2026-03-03", rating=4.5, liked=True),
        entry(poster("d"), "2026-03-04", rating=4.5, liked=False),
        entry(poster("e"), "2026-03-05", rating=4.5, liked=True),
        entry(poster("f"), "2026-03-06", rating=4.0),
        entry(poster("g"), "2026-03-07", rating=4.5, liked=True),
    ]
    out = favoriler.hesapla(year_data(es))
    # 5,0: a. 4,5 beğenilmişler |fark| büyükten: b (4,0), e ve g (2,0; erken izleme önce), c (1,0);
    # beğenilmemiş d 4,5 içinde sona kalır ve ilk 5'e girmez.
    assert [f.slug for f in out.films] == ["a", "b", "e", "g", "c"]
    assert len(out.films) == 5
    assert out.films[0].slug == "a" and out.films[0].rating == 5.0


def test_favoriler_hot_take_gap_orders_liked_ties():
    es = [
        entry(
            poster("big", vote_average=3.0, vote_count=900), "2026-03-02", rating=4.5, liked=True
        ),
        entry(
            poster("small", vote_average=8.5, vote_count=900), "2026-03-01", rating=4.5, liked=True
        ),
        entry(poster("nolike"), "2026-03-03", rating=4.5),
        entry(poster("top"), "2026-03-04", rating=5.0),
    ]
    out = favoriler.hesapla(year_data(es))
    assert [f.slug for f in out.films] == ["top", "big", "small", "nolike"]
    big = out.films[1]
    assert big.diff == 6.0 and big.liked is True


def test_favoriler_date_then_slug_tie_break():
    es = [
        entry(poster("zz"), "2026-03-01", rating=4.0),
        entry(poster("bb"), "2026-03-01", rating=4.0),
        entry(poster("aa"), "2026-03-02", rating=4.0),
    ]
    out = favoriler.hesapla(year_data(es))
    assert [f.slug for f in out.films] == ["bb", "zz", "aa"]


def test_favoriler_one_record_per_film_best_rating_then_latest():
    f = poster("re")
    es = [
        entry(f, "2026-01-01", rating=3.0),
        entry(f, "2026-02-01", rating=4.5, rewatch=True),
        entry(f, "2026-03-01", rating=4.5, rewatch=True),
        entry(poster("x"), "2026-03-02", rating=4.0),
        entry(poster("y"), "2026-03-03", rating=4.0),
    ]
    out = favoriler.hesapla(year_data(es))
    assert [x.slug for x in out.films].count("re") == 1
    re = out.films[0]
    assert re.rating == 4.5 and re.watched_date == dt.date(2026, 3, 1)


def test_favoriler_requires_poster_and_rating_and_min_three():
    es = [
        entry(poster("a"), "2026-03-01", rating=5.0),
        entry(poster("b"), "2026-03-02", rating=4.0),
        entry(film("noposter", poster_path=None), "2026-03-03", rating=5.0),
        entry(poster("unrated"), "2026-03-04"),
    ]
    assert favoriler.hesapla(year_data(es)) is None  # yalnızca 2 uygun film
    es.append(entry(poster("c"), "2026-03-05", rating=3.5))
    out = favoriler.hesapla(year_data(es))
    assert [f.slug for f in out.films] == ["a", "b", "c"]
    assert all(f.poster_id is not None for f in out.films)


def test_favoriler_diff_needs_votes():
    es = [
        entry(poster("lowvotes", vote_average=9.0, vote_count=5), "2026-03-01", rating=5.0),
        entry(poster("b"), "2026-03-02", rating=4.0),
        entry(poster("c"), "2026-03-03", rating=3.5),
    ]
    out = favoriler.hesapla(year_data(es))
    assert out.films[0].slug == "lowvotes" and out.films[0].diff is None
    assert out.films[1].diff == 1.0  # 4×2 − 7,0


def test_favoriler_max_five():
    es = [entry(poster(f"f{i}"), f"2026-03-{i + 1:02d}", rating=4.0) for i in range(9)]
    assert len(favoriler.hesapla(year_data(es)).films) == 5


# --- jenerik ---


def test_jenerik_counts_unique_films_and_orders():
    fs = [
        film("f1", directors=["Zed", "Amy"], cast=["A", "B", "C", "D", "E", "F"]),
        film("f2", directors=["Amy"], cast=["A", "B"]),
        film("f3", directors=["Bob"], cast=["B", "A"]),
    ]
    es = [entry(f, f"2026-03-0{i + 1}") for i, f in enumerate(fs)]
    es.append(entry(fs[0], "2026-03-09", rewatch=True))  # tekrar film sayısını artırmaz
    j = jenerik.hesapla(year_data(es))
    assert [(k.name, k.films) for k in j.directors] == [("Amy", 2), ("Bob", 1), ("Zed", 1)]
    assert [(k.name, k.films) for k in j.cast][:3] == [("A", 3), ("B", 3), ("C", 1)]
    assert "F" not in [k.name for k in j.cast]  # billing sırası ilk 5


def test_jenerik_caps_at_twelve_and_none_when_empty():
    fs = [film(f"f{i}", directors=[f"D{i:02d}"], cast=[f"C{i:02d}"]) for i in range(20)]
    es = [entry(f, f"2026-03-{i + 1:02d}") for i, f in enumerate(fs)]
    j = jenerik.hesapla(year_data(es))
    assert len(j.directors) == len(j.cast) == ayarlar.JENERIK_MAX == 12
    assert j.directors[0].name == "D00"
    nobody = [entry(film("x", directors=[], cast=[]), "2026-03-01")]
    assert jenerik.hesapla(year_data(nobody)) is None


def test_compute_includes_new_fields():
    es = [entry(poster(f"f{i}"), f"2026-03-{i + 1:02d}", rating=4.0) for i in range(6)]
    s = compute(year_data(es))
    assert s.favoriler is not None and s.jenerik is not None


def test_favoriler_min_puan_altindaki_favori_sayilmaz():
    es = [
        entry(poster("a"), "2026-03-01", rating=5.0),
        entry(poster("b"), "2026-03-02", rating=4.0),
        entry(poster("c"), "2026-03-03", rating=3.5),
        entry(poster("d"), "2026-03-04", rating=3.0),
        entry(poster("e"), "2026-03-05", rating=2.0),
    ]
    out = favoriler.hesapla(year_data(es))
    assert [f.slug for f in out.films] == ["a", "b", "c"]
    # 3,5 ve üstü film FAVORI_MIN'den az ise favoriler yok
    assert favoriler.hesapla(year_data(es[:2] + es[3:])) is None


def test_adlandir_tries_second_nearest_before_repeating():
    # iki kahverengi: ikinci renk yakın başka bir ada (kullanılmamış) kayar; uzaksa aynı ad kalır
    adlar = renk_adi.adlandir(["#5a3b27", "#5f3d2a"])
    assert adlar[0] == renk_adi.en_yakin("#5a3b27")
    assert adlar[1] != adlar[0]
    # birbirinden çok uzak renkler hiç etkilenmez
    assert renk_adi.adlandir(["#a3401f", "#165175"]) == [
        renk_adi.en_yakin("#a3401f"),
        renk_adi.en_yakin("#165175"),
    ]
    # ikinci ad çok uzaksa tekrar (arayüz açık/koyu ekler)
    assert (
        renk_adi.adlandir(["#ffffff", "#ffffff"]) == ["white", "white"]
        or renk_adi.adlandir(["#ffffff", "#ffffff"])[0] == "white"
    )


# --- yıl içinde çıkanlar ---
def _cikan(i: int, rating, *, year=2026, **kw):
    return entry(film(f"c{i:02}", year=year, **kw), f"2026-05-{i + 1:02}", rating=rating)


def test_yil_cikanlar_yalniz_o_yilin_puanli_filmleri_en_cok_on():
    es = [_cikan(i, 0.5 + (i % 10) * 0.5) for i in range(12)]
    es += [_cikan(20, 5, year=2025), _cikan(21, None)]  # eski film ve puansız film girmez
    out = favoriler.hesapla_cikanlar(year_data(es))
    assert out is not None and out.rated == 12 and len(out.films) == 10
    assert {f.year for f in out.films} == {2026}
    puanlar = [f.rating for f in out.films]
    assert puanlar == sorted(puanlar, reverse=True)


def test_yil_cikanlar_dusuk_puan_ve_afissiz_film_de_girer_besten_az_none():
    es = [_cikan(i, 2.0, poster_path=None) for i in range(5)]
    out = favoriler.hesapla_cikanlar(year_data(es))
    assert out is not None and len(out.films) == 5
    assert favoriler.hesapla_cikanlar(year_data(es[:4])) is None


def test_yil_cikanlar_letterboxd_yili_yoksa_tmdb_tarihi():
    es = [_cikan(i, 4, year=None, release_date="2026-02-01") for i in range(5)]
    assert favoriler.hesapla_cikanlar(year_data(es)) is not None
