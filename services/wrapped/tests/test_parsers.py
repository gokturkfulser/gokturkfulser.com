"""Diary/film/watchlist ayrıştırıcıları: Faz 0'daki gerçek HTML'den kısaltılmış fixture'larla."""

import datetime as dt

from app.letterboxd import parse_diary_page, parse_film_page, parse_watchlist_page
from tests.helpers import fixture


def test_diary_rows_parse():
    page = parse_diary_page(fixture("diary_sayfa1.html"))
    assert len(page.entries) == 4
    assert page.has_next is True
    for e in page.entries:
        assert e.film.slug and e.film.title
        assert e.watched_date.year == 2026 and e.watched_date.month == 3
        assert e.liked is None  # anonim görünümde beğeni bilinmiyor
    ratings = [e.rating for e in page.entries]
    assert None in ratings  # puansız satır
    assert all(r is None or (0.5 <= r <= 5 and r * 2 == int(r * 2)) for r in ratings)
    assert any(e.has_review for e in page.entries)
    assert (
        sum(e.rewatch for e in page.entries) == 1
    )  # gerçek rewatch satırı (2025-12 diary sayfasından)
    assert page.entries[0].watched_date == dt.date(2026, 3, 10)


def test_diary_half_star_mapping():
    html = fixture("diary_sayfa1.html").replace("rated-8", "rated-7", 1)
    first_rated = next(e for e in parse_diary_page(html).entries if e.rating is not None)
    assert first_rated.rating in {x / 2 for x in range(1, 11)}


def test_last_page_has_no_next():
    page = parse_diary_page(fixture("diary_son_sayfa.html"))
    assert len(page.entries) == 2
    assert page.has_next is False


def test_film_page_tmdb_id_from_body_attrs():
    tmdb_id, tmdb_type = parse_film_page(fixture("film_sayfasi.html"))
    assert (tmdb_id, tmdb_type) == (1580542, "movie")


def test_film_page_tmdb_id_falls_back_to_link():
    html = '<html><body><a href="https://www.themoviedb.org/tv/123/">TMDB</a></body></html>'
    assert parse_film_page(html) == (123, "tv")
    assert parse_film_page("<html><body></body></html>") == (None, None)


def test_watchlist_parse():
    page = parse_watchlist_page(fixture("watchlist_sayfa1.html"))
    assert len(page.items) == 3
    assert page.has_next is True
    first = page.items[0].film
    assert first.slug and first.title and first.year
    assert "(" not in first.title  # "(2026)" başlıktan ayrıldı
