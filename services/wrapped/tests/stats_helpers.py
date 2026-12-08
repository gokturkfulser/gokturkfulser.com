"""Stats testleri için sentetik YearData üreticileri (kişisel veri yok)."""

import datetime as dt

from app.schemas import DiaryItem, FilmInfo, YearCounts, YearData


def film(slug="f", **kw) -> FilmInfo:
    base = dict(
        slug=slug, title=slug.upper(), year=2000, letterboxd_uri=None, tmdb_id=1,
        tmdb_match="search", tmdb_match_confidence=0.95, tmdb_enriched=True, runtime=100,
        genres=["Drama"], production_countries=["US"], original_language="en",
        vote_average=7.0, vote_count=5000, release_date="2000-05-05", directors=["Dir A"],
        cast=["Act A"],
    )  # fmt: skip
    return FilmInfo(**(base | kw))


def entry(f: FilmInfo, date: str, rating=None, liked=None, rewatch=False) -> DiaryItem:
    return DiaryItem(
        watched_date=dt.date.fromisoformat(date), logged_date=None, rating=rating,
        rewatch=rewatch, liked=liked, has_review=False, review_text=None, tags=[],
        source="scrape", film=f,
    )  # fmt: skip


def year_data(entries: list[DiaryItem], year=2026) -> YearData:
    counts = YearCounts(
        diary_entries=len(entries), unique_films=len({e.film.slug for e in entries}),
        rewatches=0, reviews=0, rated_entries=0, liked_entries=None, total_runtime_minutes=0,
        entries_without_runtime=0, watchlist=0, rating_distribution={}, tmdb_unmatched_films=0,
    )  # fmt: skip
    return YearData(
        username="x", year=year, sources={}, watchlist_available=False, counts=counts,
        diary=entries, watchlist=[], tmdb_unmatched=[],
    )  # fmt: skip


def many(n: int, start="2026-03-01", **kw) -> list[DiaryItem]:
    """n farklı film, ardışık günler."""
    d0 = dt.date.fromisoformat(start)
    return [
        entry(film(f"m{i}", **kw), (d0 + dt.timedelta(days=i)).isoformat(), rating=3.0)
        for i in range(n)
    ]
