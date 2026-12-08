"""Stats metrikleri: saf fonksiyonlar, sentetik YearData (DB/ağ yok)."""

import datetime as dt

import pytest

from app.stats import (
    ag,
    compute,
    en_uzun_seri,
    en_yogun_hafta,
    heatmap,
    hot_take,
    kisa_filmler,
    kisiler,
    maraton_gunleri,
    mevsimsellik,
    obscurity,
    oduller,
    poster_mozaik,
    sinema_yasi,
    toplam_sure,
    ulkeler,
    yilin_paleti,
)
from tests.stats_helpers import entry, film, many, year_data


def test_everything_null_on_empty_data():
    s = compute(year_data([]))
    assert s.entries == 0
    names = [
        "heatmap",
        "en_uzun_seri",
        "en_yogun_hafta",
        "maraton_gunleri",
        "toplam_sure",
        "mevsimsellik",
        "hot_take",
        "obscurity",
        "sinema_yasi",
        "ulkeler",
        "diller",
        "oduller",
    ]
    for name in names:
        assert getattr(s, name) is None, name


# --- heatmap ---
def test_heatmap_counts_per_day_and_leap_year():
    es = [entry(film(f"a{i}"), "2026-01-01") for i in range(3)] + many(4, "2026-12-28")
    h = heatmap.hesapla(year_data(es))
    assert len(h.counts) == 365 and h.counts[0] == 3 and h.max_count == 3
    assert h.counts[-1] == 1 and h.active_days == 5 and h.counted == 7
    assert len(heatmap.hesapla(year_data(many(6, "2024-02-27"), year=2024)).counts) == 366


def test_heatmap_null_below_threshold():
    assert heatmap.hesapla(year_data(many(4))) is None


# --- en_uzun_seri ---
def test_longest_streak_with_start_end_and_gaps():
    es = many(3, "2026-03-01") + many(5, "2026-04-10") + many(2, "2026-06-01")
    s = en_uzun_seri.hesapla(year_data(es))
    assert (s.days, s.start, s.end) == (5, dt.date(2026, 4, 10), dt.date(2026, 4, 14))
    assert s.active_days == 10


def test_streak_ties_pick_earliest_and_same_day_duplicates_count_once():
    es = many(3, "2026-03-01") + many(3, "2026-05-01") + [entry(film("dup"), "2026-03-01")]
    s = en_uzun_seri.hesapla(year_data(es))
    assert s.days == 3 and s.start == dt.date(2026, 3, 1)


def test_streak_null_when_no_two_consecutive_days():
    es = [entry(film(f"a{i}"), f"2026-03-{1 + 3 * i:02d}") for i in range(4)]
    assert en_uzun_seri.hesapla(year_data(es)) is None


# --- en_yogun_hafta ---
def test_busiest_iso_week_is_clipped_to_the_year():
    # ISO 2026-W53 = 2026-12-28 .. 2027-01-03; 2027 kayıtları sayılmaz, hafta 31 Aralık'ta biter
    es = [
        entry(film(f"a{i}"), d)
        for i, d in enumerate(
            ["2026-12-28", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]
        )
    ]
    es += [entry(film("z"), "2026-03-03")]
    w = en_yogun_hafta.hesapla(year_data(es))
    assert (w.iso_year, w.iso_week, w.count) == (2026, 53, 3)
    assert w.week_start == dt.date(2026, 12, 28)
    assert (w.start, w.end) == (dt.date(2026, 12, 28), dt.date(2026, 12, 31))
    assert [f.watched_date.isoformat() for f in w.films][0] == "2026-12-28"


def test_busiest_week_start_is_clipped_to_january_first():
    # 2026-01-01 Per: ISO 2026-W1 = 2025-12-29 .. 2026-01-04
    es = [entry(film(f"a{i}"), f"2026-01-0{1 + i}") for i in range(4)]
    w = en_yogun_hafta.hesapla(year_data(es))
    assert w.week_start == dt.date(2025, 12, 29)
    assert (w.start, w.end) == (dt.date(2026, 1, 1), dt.date(2026, 1, 4))


def test_busiest_week_ranks_by_long_films_and_reports_shorts_separately():
    kisa = [
        entry(film(f"k{i}", runtime=10), f"2026-03-0{2 + i % 5}") for i in range(9)
    ]  # W10: 9 kısa
    uzun = [entry(film(f"u{i}", runtime=100), f"2026-05-0{4 + i}") for i in range(3)]  # W19: 3 uzun
    w = en_yogun_hafta.hesapla(year_data(kisa + uzun))
    assert w.iso_week == 19
    assert (w.count, w.long_count, w.short_count, w.unknown_count) == (3, 3, 0, 0)
    mixed = year_data(kisa + uzun + [entry(film("k_extra", runtime=5), "2026-05-05")])
    w = en_yogun_hafta.hesapla(mixed)
    assert (w.count, w.long_count, w.short_count) == (4, 3, 1)
    assert sorted(f.duration for f in w.films) == ["long", "long", "long", "short"]


def test_busiest_week_null_when_max_below_threshold():
    es = [entry(film(f"a{i}"), f"2026-03-{1 + 7 * i:02d}") for i in range(4)]
    assert en_yogun_hafta.hesapla(year_data(es)) is None


# --- maraton_gunleri ---
def test_marathon_by_count_or_by_runtime_and_top_selection():
    es = [entry(film(f"c{i}", runtime=80), "2026-02-01") for i in range(3)]  # 3 film, 240 dk
    es += [
        entry(film("long1", runtime=170), "2026-02-10"),
        entry(film("long2", runtime=180), "2026-02-10"),
    ]  # 350 dk
    es += [entry(film("n", runtime=100), "2026-02-20")]
    m = maraton_gunleri.hesapla(year_data(es))
    assert [d.date.isoformat() for d in m.days] == ["2026-02-10", "2026-02-01"]
    assert m.top.runtime_minutes == 350 and m.top.count == 2
    assert m.excluded == {"no_runtime": 0}


def test_marathon_not_triggered_by_short_films():
    es = [entry(film(f"k{i}", runtime=12), "2026-02-01") for i in range(6)]  # 6 kısa, 72 dk
    assert maraton_gunleri.hesapla(year_data(es + many(5))) is None


def test_marathon_not_triggered_by_unknown_runtime():
    es = [entry(film(f"c{i}", runtime=None), "2026-02-01") for i in range(3)]
    assert maraton_gunleri.hesapla(year_data(es)) is None


def test_marathon_counts_two_long_plus_shorts_only_by_runtime():
    es = [entry(film("l1", runtime=90), "2026-02-01"), entry(film("l2", runtime=95), "2026-02-01")]
    es += [entry(film(f"k{i}", runtime=15), "2026-02-01") for i in range(3)]
    assert maraton_gunleri.hesapla(year_data(es)) is None  # 2 uzun, 230 dk: ikisi de eşik altı
    es.append(entry(film("l3", runtime=90), "2026-02-01"))
    m = maraton_gunleri.hesapla(year_data(es))
    assert (m.top.count, m.top.long_count, m.top.short_count) == (6, 3, 3)
    assert m.top.runtime_minutes == 90 + 95 + 45 + 90


def test_marathon_by_runtime_includes_missing_runtime_report():
    es = [entry(film("a", runtime=200), "2026-02-01"), entry(film("b", runtime=150), "2026-02-01")]
    es.append(entry(film("c", runtime=None), "2026-02-01"))
    m = maraton_gunleri.hesapla(year_data(es))
    assert m.top.runtime_minutes == 350 and m.excluded == {"no_runtime": 1}


# --- heatmap: en yoğun gün ---
def test_busiest_day_ranks_by_long_films_and_reports_shorts():
    a = [entry(film(f"a{i}", runtime=100), "2026-04-01") for i in range(2)]
    a += [entry(film(f"as{i}", runtime=10), "2026-04-01") for i in range(5)]
    b = [entry(film("b1", runtime=100), "2026-04-02")]
    b += [entry(film(f"bs{i}", runtime=10), "2026-04-02") for i in range(9)]
    b += [entry(film("bu", runtime=None), "2026-04-02")]
    h = heatmap.hesapla(year_data(a + b))
    d = h.busiest_day
    assert d.date == dt.date(2026, 4, 1)
    assert (d.count, d.long_count, d.short_count, d.unknown_count) == (7, 2, 5, 0)
    assert h.max_count == 11  # renk yoğunluğu hâlâ tüm kayıtlarla


def test_busiest_day_tie_prefers_more_entries_then_earliest():
    es = [entry(film("x1", runtime=100), "2026-04-05"), entry(film("x2", runtime=10), "2026-04-05")]
    es += [entry(film("y1", runtime=100), "2026-04-03")]
    es += many(4, start="2026-06-01")
    assert heatmap.hesapla(year_data(es)).busiest_day.date == dt.date(2026, 4, 5)


# --- kisa_filmler ---
def test_short_films_count_minutes_and_anthology_prefix():
    es = [
        entry(film("z1", title="Zima Anth: Blue", runtime=10), "2026-03-01"),
        entry(film("z2", title="zima anth - Ice", runtime=12), "2026-03-02"),
        entry(film("z3", title="Zima Anth: Fire", runtime=8), "2026-03-03"),
        entry(film("s1", title="Solo Short", runtime=20), "2026-03-04"),
        entry(film("l1", title="Zima Anth: Feature", runtime=120), "2026-03-05"),  # uzun: sayılmaz
        entry(film("u1", title="Zima Anth: Unknown", runtime=None), "2026-03-06"),
    ]
    k = kisa_filmler.hesapla(year_data(es))
    assert (k.count, k.minutes) == (4, 50)
    assert k.series.name == "Zima Anth" and k.series.count == 4  # bilinmeyen runtime dahil
    assert k.unknown_episodes == 1 and k.second_series is None
    assert k.excluded == {"no_runtime": 1}


def test_short_films_series_needs_three_and_null_when_few_shorts():
    es = [
        entry(film("a", title="Ser: One", runtime=10), "2026-03-01"),
        entry(film("b", title="Ser: Two", runtime=10), "2026-03-02"),
        entry(
            film("c", title="Spider-Man", runtime=10), "2026-03-03"
        ),  # tire kelime içinde: önek yok
    ]
    k = kisa_filmler.hesapla(year_data(es))
    assert k.count == 3 and k.series is None
    assert kisa_filmler.hesapla(year_data(es[:2])) is None
    assert kisa_filmler.hesapla(year_data(many(6))) is None


def test_short_series_found_among_unknown_runtimes_and_second_series():
    es = [
        entry(film(f"x{i}", title=f"Zima Anth - Ep {i}", runtime=None), f"2026-04-{i + 1:02d}")
        for i in range(15)
    ]
    es += [
        entry(film(f"y{i}", title=f"Bolum: Part {i}", runtime=7), f"2026-05-{i + 1:02d}")
        for i in range(3)
    ]
    k = kisa_filmler.hesapla(year_data(es))
    assert (k.series.name, k.series.count) == ("Zima Anth", 15)
    assert (k.second_series.name, k.second_series.count) == ("Bolum", 3)
    assert k.unknown_episodes == 15 and (k.count, k.minutes) == (3, 21)
    only = kisa_filmler.hesapla(year_data(es[:15]))
    assert only.count == 0 and only.series.count == 15  # kısa yok ama seri var


def test_prefix_pattern():
    assert kisa_filmler.onek("Love, Death & Robots: Zima Blue") == "Love, Death & Robots"
    assert kisa_filmler.onek("Shorts - Part 1") == "Shorts"
    assert kisa_filmler.onek("Plain Title") is None
    assert kisa_filmler.onek("Spider-Man") is None


# --- toplam_sure ---
def test_total_runtime_parts_comparison_and_excluded():
    es = many(10, runtime=150) + [entry(film("x", runtime=None), "2026-08-01")]
    t = toplam_sure.hesapla(year_data(es))
    assert t.minutes == 1500 and t.hours == 25
    assert (t.days_part, t.hours_part, t.minutes_part) == (1, 1, 0)
    assert t.excluded == {"no_runtime": 1} and t.counted == 10
    assert t.featured == "harry_potter_saga"  # toplamı (1500) aşmayan en uzun (1178)
    assert t.comparisons[0].key == "harry_potter_saga" and t.comparisons[0].ratio == 1.27


def test_total_runtime_null_below_one_hour_and_no_featured_when_nothing_fits():
    assert toplam_sure.hesapla(year_data(many(1, runtime=50))) is None
    t = toplam_sure.hesapla(year_data(many(1, runtime=120)))
    assert t.minutes == 120 and t.featured is None


# --- mevsimsellik ---
def test_seasonality_finds_genre_peak_month_with_lift():
    es = []
    for i in range(6):  # Haziran: 6 korku
        es.append(entry(film(f"h{i}", genres=["Horror"]), f"2026-06-{i + 1:02d}"))
    for i in range(24):  # yıl boyu drama (her ay 2)
        es.append(entry(film(f"d{i}", genres=["Drama"]), f"2026-{i // 2 + 1:02d}-{15 + i % 2:02d}"))
    m = mevsimsellik.hesapla(year_data(es))
    top = m.findings[0]
    assert (top.genre, top.month, top.count) == ("Horror", 6, 6)
    assert top.lift > 1.3 and len(m.findings) <= 2
    assert next(x for x in m.months if x.month == 6).genres["Horror"] == 6


def test_seasonality_requires_three_films_in_month_and_enough_entries():
    es = [entry(film(f"d{i}", genres=["Drama"]), f"2026-{i % 12 + 1:02d}-10") for i in range(24)]
    es += [entry(film(f"h{i}", genres=["Horror"]), "2026-06-20") for i in range(2)]  # yalnız 2
    assert mevsimsellik.hesapla(year_data(es)) is None
    assert mevsimsellik.hesapla(year_data(many(10, genres=["Drama"]))) is None  # < 20 kayıt


def test_seasonality_reports_entries_without_genres():
    es = [entry(film(f"h{i}", genres=["Horror"]), f"2026-06-{i + 1:02d}") for i in range(6)]
    es += [
        entry(film(f"d{i}", genres=["Drama"]), f"2026-{i // 2 + 1:02d}-{15 + i % 2:02d}")
        for i in range(24)
    ]
    es += [entry(film("g", genres=[]), "2026-07-07")]
    assert mevsimsellik.hesapla(year_data(es)).excluded == {"no_genres": 1}


# --- hot_take ---
def hot_data():
    es = []
    for i in range(10):  # puan 3 (=6), vote_average 7 -> fark -1
        es.append(
            entry(
                film(f"n{i}", vote_average=7.0, vote_count=500), f"2026-03-{i + 1:02d}", rating=3.0
            )
        )
    return es


def test_hot_take_index_and_formula():
    h = hot_take.hesapla(year_data(hot_data()))
    assert h.eligible == 10 and h.mean_abs_diff == 1.0 and h.mean_diff == -1.0
    assert h.index == 33.3  # 1.0 / 3.0 * 100


def test_hot_take_excludes_unrated_untmdb_and_low_votes_with_counts():
    es = hot_data() + [
        entry(film("u"), "2026-04-01"),  # puansız
        entry(
            film("t", tmdb_enriched=False, vote_average=None, vote_count=None),
            "2026-04-02",
            rating=4.0,
        ),
        entry(film("l", vote_count=99), "2026-04-03", rating=4.0),
    ]
    h = hot_take.hesapla(year_data(es))
    assert h.eligible == 10
    assert h.excluded == {"unrated": 1, "no_tmdb": 1, "low_votes": 1}
    assert hot_take.hesapla(year_data(hot_data()[:9])) is None


def test_loved_bad_and_disliked_classic():
    es = hot_data()
    es.append(entry(film("kotu", vote_average=4.0, vote_count=300), "2026-05-01", rating=4.5))  # +5
    es.append(
        entry(film("klasik", vote_average=8.5, vote_count=20000), "2026-05-02", rating=2.0)
    )  # -4.5
    es.append(
        entry(film("klasik2", vote_average=7.6, vote_count=1500), "2026-05-03", rating=1.0)
    )  # -5.6
    es.append(
        entry(film("populer", vote_average=8.0, vote_count=500), "2026-05-04", rating=1.0)
    )  # -6 ama <1000 oy
    h = hot_take.hesapla(year_data(es))
    assert h.sevdigin_kotu_film.film.slug == "kotu" and h.sevdigin_kotu_film.diff == 5.0
    assert h.begenmedigin_klasik.film.slug == "klasik2" and h.begenmedigin_klasik.diff == -5.6


def test_rewatches_average_into_one_film():
    es = hot_data() + [
        entry(film("r", vote_average=6.0), "2026-06-01", rating=4.0),
        entry(film("r", vote_average=6.0), "2026-06-02", rating=2.0, rewatch=True),
    ]
    h = hot_take.hesapla(year_data(es))
    assert h.eligible == 11  # rewatch ayrı film sayılmaz; puan ortalaması 3 -> fark 0


# --- obscurity ---
def test_obscurity_label_boundaries_and_rarest():
    mk = lambda votes: [  # noqa: E731
        entry(film(f"o{i}", vote_count=votes), f"2026-03-{i + 1:02d}") for i in range(10)
    ]
    assert obscurity.hesapla(year_data(mk(50_000))).label == "mainstream"
    assert obscurity.hesapla(year_data(mk(500))).label == "niche"
    assert obscurity.hesapla(year_data(mk(2_000))).label == "balanced"
    es = mk(5000) + [entry(film("rare", vote_count=3), "2026-09-09")]
    o = obscurity.hesapla(year_data(es))
    assert o.most_obscure.slug == "rare" and o.most_obscure_votes == 3
    assert o.median_votes == 5000


def test_obscurity_excludes_missing_and_zero_votes_and_null_when_few():
    es = many(10, vote_count=5000) + [
        entry(film("a", tmdb_enriched=False, vote_count=None), "2026-09-01"),
        entry(film("b", vote_count=0), "2026-09-02"),
    ]
    o = obscurity.hesapla(year_data(es))
    assert o.excluded == {"no_tmdb": 1, "no_votes": 1} and o.counted == 10
    assert obscurity.hesapla(year_data(many(9))) is None


# --- sinema_yasi ---
def test_cinema_age_median_decades_oldest_newest():
    years = [1950, 1960, 1960, 1975, 1980, 1995, 2005, 2015, 2020, 2025]
    es = [
        entry(film(f"y{i}", release_date=f"{y}-01-01"), f"2026-03-{i + 1:02d}")
        for i, y in enumerate(years)
    ]
    s = sinema_yasi.hesapla(year_data(es))
    assert s.median_age == 2026 - 1987.5  # medyan(1980, 1995) = 1987.5
    assert s.hypothetical_age == s.median_age + 20
    assert {d.decade: d.count for d in s.decades}[1960] == 2
    assert s.oldest.film.slug == "y0" and s.newest.release_date == "2025-01-01"


def test_cinema_age_counts_missing_dates_and_null_when_few():
    es = many(10) + [entry(film("nd", release_date=None), "2026-09-09")]
    assert sinema_yasi.hesapla(year_data(es)).excluded == {"no_release_date": 1}
    assert sinema_yasi.hesapla(year_data(many(9))) is None


# --- ulkeler / diller ---
def test_countries_and_languages_count_each_film_once_per_country():
    es = [
        entry(film(f"u{i}", production_countries=c, original_language=lang), f"2026-03-{i + 1:02d}")
        for i, (c, lang) in enumerate([(["US", "GB"], "en")] * 3 + [(["TR"], "tr")] * 2)
    ]
    d = year_data(es)
    u = ulkeler.hesapla_ulkeler(d)
    assert u.countries == {"GB": 3, "US": 3, "TR": 2} and u.country_count == 3
    assert list(u.countries)[0] == "GB"  # eşitlikte alfabetik
    assert ulkeler.hesapla_diller(d).languages == {"en": 3, "tr": 2}
    assert ulkeler.hesapla_diller(d).language_count == 2


def test_countries_null_when_few_and_excluded_reported():
    assert ulkeler.hesapla_ulkeler(year_data(many(4))) is None
    es = many(5) + [entry(film("n", tmdb_enriched=False, production_countries=[]), "2026-09-01")]
    assert ulkeler.hesapla_ulkeler(year_data(es)).excluded == {"no_tmdb": 1, "no_countries": 0}


# --- oduller ---
def test_film_of_the_year_tie_break_order():
    a = film("a", vote_average=7.0)
    b = film("b", vote_average=7.0)
    c = film("c", vote_average=5.0)
    es = many(10) + [
        entry(a, "2026-05-01", rating=5.0),
        entry(b, "2026-05-02", rating=5.0, liked=True),  # beğeni eşitliği bozar
        entry(c, "2026-05-03", rating=5.0, liked=True),  # beğeni eşit -> hot take farkı büyük olan
    ]
    o = oduller.hesapla(year_data(es))
    assert o.yilin_filmi.film.slug == "c"  # 5*2-5 = 5 > 5*2-7 = 3
    # beğeni de farkı da eşitse en erken izleme tarihi
    es2 = many(10) + [
        entry(film("x1"), "2026-06-02", rating=5.0),
        entry(film("x2"), "2026-06-01", rating=5.0),
    ]
    assert oduller.hesapla(year_data(es2)).yilin_filmi.film.slug == "x2"


def test_disappointment_skips_the_disliked_classic():
    es = many(10, vote_average=7.0)
    es.append(
        entry(film("klasik", vote_average=8.5, vote_count=20000), "2026-05-01", rating=1.0)
    )  # -6.5
    es.append(
        entry(film("hayal", vote_average=7.0, vote_count=800), "2026-05-02", rating=1.5)
    )  # -4
    o = oduller.hesapla(year_data(es))
    assert o.hayal_kirikligi.film.slug == "hayal" and o.hayal_kirikligi.diff == -4.0
    # klasik olmayan en negatif zaten ilkiyse atlanmaz
    es2 = many(10, vote_average=7.0) + [
        entry(film("p", vote_average=7.0, vote_count=800), "2026-05-02", rating=0.5)
    ]
    assert oduller.hesapla(year_data(es2)).hayal_kirikligi.film.slug == "p"


def test_longest_shortest_oldest_with_ties():
    es = [
        entry(film("a", runtime=200, release_date="1950-01-01"), "2026-03-02"),
        entry(film("b", runtime=200, release_date="1950-01-01"), "2026-03-01"),
        entry(film("c", runtime=60, release_date="2020-01-01"), "2026-03-03"),
    ]
    o = oduller.hesapla(year_data(es))
    assert (
        o.en_uzun_yolculuk.film.slug == "b" and o.en_uzun_yolculuk.runtime == 200
    )  # eşitlik: erken tarih
    assert o.en_kisa.film.slug == "c"
    assert o.en_eski.film.slug == "a"  # b ödül aldı (en uzun): sıradaki aday


def test_director_and_actor_and_billing_limit():
    es = [
        entry(
            film("a", directors=["D1"], cast=["A1", "A2", "A3", "A4", "A5", "Cameo"]),
            "2026-03-01",
            rating=4.0,
        ),
        entry(film("b", directors=["D1", "D2"], cast=["A1", "Cameo"]), "2026-03-02", rating=2.0),
        entry(
            film("c", directors=["D2"], cast=["Cameo", "X", "Y", "Z", "W", "A1"]),
            "2026-03-03",
            rating=5.0,
        ),
    ]
    o = kisiler.hesapla(year_data(es))
    # D1 ve D2 ikişer film; ortalama 3.0 < 3.5 -> eşitlikte yüksek ortalama (D2) kazanır
    assert o.yonetmen.name == "D2" and o.yonetmen.films == 2
    assert o.yonetmen.avg_rating == 3.5
    # billing ilk 5: A1 yalnızca a ve b'de (c'de 6. sırada); Cameo yalnızca b ve c'de (a'da 6.).
    # İkisi de 2 film; ortalama puan A1 3.0 < Cameo 3.5 -> Cameo
    assert o.oyuncu.name == "Cameo" and o.oyuncu.films == 2


def test_people_null_when_nobody_has_two_films():
    es = [
        entry(film(f"f{i}", directors=[f"D{i}"], cast=[f"A{i}"]), f"2026-03-{i + 1:02d}")
        for i in range(4)
    ]
    assert kisiler.hesapla(year_data(es)) is None


def test_awards_report_excluded_counts():
    es = many(3) + [
        entry(film("u", runtime=None, release_date=None, tmdb_enriched=False), "2026-09-09")
    ]
    o = oduller.hesapla(year_data(es))
    assert o.excluded["no_runtime"] == 1 and o.excluded["no_release_date"] == 1
    assert o.excluded["no_tmdb"] == 1 and o.excluded["unrated"] == 1


@pytest.mark.parametrize("n", [0, 1])
def test_compute_never_raises_on_tiny_data(n):
    compute(year_data(many(n)))


# --- sinema yaşı çerçevesi ---
def test_cinema_age_frame_guncel_when_median_below_five():
    es = [
        entry(film(f"n{i}", release_date=f"{2026 - (i % 3)}-02-02"), f"2026-03-{i + 1:02d}")
        for i in range(12)
    ]
    es += [entry(film("old", release_date="1950-01-01"), "2026-04-01")]
    y = sinema_yasi.hesapla(year_data(es))
    assert y.cerceve == "guncel" and y.median_age < 5
    assert y.recent_films == 12 and y.recent_share == round(12 / 13, 4)
    assert y.current_year_films == 4 and y.oldest.release_date == "1950-01-01"


def test_cinema_age_frame_yas_when_median_five_or_more():
    es = [
        entry(film(f"n{i}", release_date="2016-02-02"), f"2026-03-{i + 1:02d}") for i in range(10)
    ]
    y = sinema_yasi.hesapla(year_data(es))
    assert y.cerceve == "yas" and y.median_age == 10 and y.hypothetical_age == 30
    assert y.recent_films == 0


# --- hot take: klasik / crowd_favorite ---
def _hot_with(release_date, year=2026):
    es = [
        entry(film(f"h{i}", vote_average=7.0, vote_count=500), f"2026-03-{i + 1:02d}", rating=3.5)
        for i in range(10)
    ]
    es.append(
        entry(
            film("x", vote_average=8.5, vote_count=5000, release_date=release_date),
            "2026-04-01",
            rating=1.0,
        )
    )
    return hot_take.hesapla(year_data(es, year=year))


def test_disliked_old_film_is_a_classic_and_recent_one_a_crowd_favorite():
    old = _hot_with("2000-01-01")
    assert old.begenmedigin_tur == "classic" and old.begenmedigin_klasik.age == 26
    boundary = _hot_with("2011-06-01")  # tam 15 yaş
    assert boundary.begenmedigin_tur == "classic"
    new = _hot_with("2020-06-01")
    assert new.begenmedigin_tur == "crowd_favorite" and new.begenmedigin_klasik.age == 6
    assert _hot_with(None).begenmedigin_tur == "crowd_favorite"


# --- ödüller: bir film en fazla bir ödül ---
def test_a_film_gets_at_most_one_award_in_fixed_order():
    es = [
        # 'w' yılın filmi + en uzun + en eski adayı; sonraki ödüllerde atlanmalı
        entry(film("w", runtime=240, release_date="1930-01-01"), "2026-03-01", rating=5.0),
        entry(film("m", runtime=150, release_date="1960-01-01"), "2026-03-02", rating=3.5),
        entry(film("n", runtime=45, release_date="1990-01-01"), "2026-03-03", rating=3.5),
        entry(film("sh", runtime=12, release_date="1940-01-01"), "2026-03-04", rating=3.5),
    ]
    o = oduller.hesapla(year_data(es))
    assert o.yilin_filmi.film.slug == "w"
    assert o.en_uzun_yolculuk.film.slug == "m"  # w atlandı
    assert o.en_eski.film.slug == "sh"  # w atlandı; kısa filmler en eski olabilir
    assert o.en_kisa.film.slug == "n"  # yalnızca uzunlar; kısa 'sh' hiçbir zaman en kısa değil
    slugs = [
        a.film.slug
        for a in (o.yilin_filmi, o.hayal_kirikligi, o.en_uzun_yolculuk, o.en_eski, o.en_kisa)
        if a
    ]
    assert len(slugs) == len(set(slugs))
    assert o.excluded["short_films"] == 1


def test_shortest_award_null_when_no_long_films():
    es = [
        entry(film(f"k{i}", runtime=10 + i), f"2026-03-{i + 1:02d}", rating=3.0) for i in range(3)
    ]
    assert oduller.hesapla(year_data(es)).en_kisa is None


# --- poster_mozaik / yilin_paleti / ag ---
def renkli(slug, hue, light=0.5, sat=0.6, hexc="#aa3333", **kw):
    return film(
        slug, poster_path=f"/{slug}.jpg", tmdb_id=hash(slug) % 100000, poster_dominant=hexc,
        poster_hue=hue, poster_lightness=light, poster_saturation=sat, poster_gray=False, **kw,
    )  # fmt: skip


def test_poster_mozaik_sorting_and_counts():
    fs = [
        renkli("blue", 220),
        renkli("red2", 5, light=0.7),
        renkli("red1", 5, light=0.3),
        renkli("green", 120),
        film("grey", poster_path="/g.jpg", poster_dominant="#808080", poster_gray=True,
             poster_saturation=0.0, poster_hue=0.0, poster_lightness=0.5),
        film("nocolor", poster_path="/n.jpg"),
        film("noposter", poster_path=None),
    ]  # fmt: skip
    es = [entry(f, f"2026-03-{i + 1:02d}") for i, f in enumerate(fs)]
    es.append(entry(fs[0], "2026-03-20", rewatch=True))  # tekrar: tek film
    m = poster_mozaik.hesapla(year_data(es))
    assert [f.slug for f in m.films] == [
        "red1", "red2", "green", "blue", "nocolor", "grey", "noposter",
    ]  # fmt: skip
    assert (m.with_poster, m.without_poster) == (6, 1)
    assert m.films[0].poster_id is not None and m.films[-1].poster_id is None


def test_poster_mozaik_snake_lightness_between_hue_buckets():
    # 30° kovalar: 0-29 kova 0 (artan açıklık), 30-59 kova 1 (azalan), 60-89 kova 2 (artan).
    fs = [
        renkli("b2_dark", 70, light=0.2), renkli("b2_light", 70, light=0.8),
        renkli("b1_dark", 40, light=0.2), renkli("b1_light", 40, light=0.8),
        renkli("b0_dark", 10, light=0.2), renkli("b0_light", 10, light=0.8),
    ]  # fmt: skip
    es = [entry(f, f"2026-03-{i + 1:02d}") for i, f in enumerate(fs)]
    m = poster_mozaik.hesapla(year_data(es))
    assert [f.slug for f in m.films] == [
        "b0_dark", "b0_light", "b1_light", "b1_dark", "b2_dark", "b2_light",
    ]  # fmt: skip


def test_poster_mozaik_null_when_few_posters():
    es = [entry(renkli(f"r{i}", 10), f"2026-03-{i + 1:02d}") for i in range(5)]
    assert poster_mozaik.hesapla(year_data(es)) is None


def test_yilin_paleti_votes_buckets_and_example():
    es = []
    for i, (slug, hue, hx) in enumerate([
        ("r1", 5, "#cc2222"), ("r2", 10, "#dd3333"), ("r3", 8, "#bb2020"),
        ("b1", 220, "#2233cc"), ("b2", 225, "#2244dd"),
        ("g1", 120, "#22aa22"),
    ], 1):  # fmt: skip
        es.append(entry(renkli(slug, hue, hexc=hx), f"2026-03-{i:02d}"))
    es.append(entry(film("grey", poster_path="/g.jpg", poster_dominant="#777777",
                         poster_gray=True, poster_saturation=0.02), "2026-03-20"))  # fmt: skip
    es.append(entry(film("none"), "2026-03-21"))
    p = yilin_paleti.hesapla(year_data(es))
    assert [(c.films) for c in p.colors] == [3, 2, 1]
    assert p.colors[0].example.slug in {"r1", "r2", "r3"}
    assert p.colors[0].example.slug == "r1"  # ortalamaya (#cc2727) en yakın üye
    assert (p.voters, p.gray_films, p.without_color) == (6, 1, 1)


def test_yilin_paleti_null_when_too_few_votes_or_colors():
    es = [entry(renkli(f"r{i}", 10), f"2026-03-{i + 1:02d}") for i in range(4)]
    assert yilin_paleti.hesapla(year_data(es)) is None
    es = [entry(renkli(f"r{i}", 10), f"2026-03-{i + 1:02d}") for i in range(8)]  # tek kova
    assert yilin_paleti.hesapla(year_data(es)) is None


def test_ag_nodes_edges_and_null():
    fs = [
        film("f1", directors=["D1"], cast=["A", "B", "C"]),
        film("f2", directors=["D1"], cast=["A", "B", "X"]),
        film("f3", directors=["D2"], cast=["A", "C", "Y"]),
        film("f4", directors=["D2"], cast=["A", "C", "Z"]),
    ]
    es = [entry(f, f"2026-03-{i + 1:02d}") for i, f in enumerate(fs)]
    a = ag.hesapla(year_data(es))
    ids = {n.id: n for n in a.nodes}
    assert set(ids) == {"D1", "D2", "A", "B", "C"}  # X/Y/Z tek filmde: düğüm değil
    assert ids["D1"].role == "director" and ids["A"].role == "actor"
    w = {(e.a, e.b): e.films for e in a.edges}
    assert w[("A", "B")] == 2 and w[("A", "D1")] == 2 and w[("A", "C")] == 3
    assert a.strongest[0].films == 3 and len(a.strongest) <= 5
    assert ag.hesapla(year_data(es[:1])) is None


def test_ag_caps_nodes_at_thirty():
    fs = [
        film(f"f{i}", directors=[f"D{i}"], cast=[f"P{j}" for j in range(5)]) for i in range(2)
    ] + [film(f"g{i}", directors=["Dx"], cast=[f"Q{i}{j}" for j in range(5)]) for i in range(8)]
    es = [entry(f, f"2026-03-{i + 1:02d}") for i, f in enumerate(fs)]
    a = ag.hesapla(year_data(es))
    assert a is None or len(a.nodes) <= 30
