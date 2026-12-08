"""TMDB başlık+yıl araması ile toplu eşleştirme (havuzlu); ZIP ve scrape ortak kullanır."""

from __future__ import annotations

from collections.abc import Callable, Iterable

from app.domain import FilmRef
from app.pool import pmap
from app.tmdb import MIN_SEARCH_CONFIDENCE, TmdbClient


def search_match(
    refs: Iterable[FilmRef],
    tmdb: TmdbClient,
    workers: int = 1,
    progress: Callable[[int, int], None] | None = None,
    should_stop: Callable[[], bool] | None = None,
) -> int:
    """Her film için TMDB araması (havuzda). Güven >= MIN_SEARCH_CONFIDENCE ise eşleşir
    (`tmdb_match='search'`), değilse en iyi aday saklanır (eşleşme sayılmaz). Arama hatası film
    eşleşmemiş kalır (loglanır, iş sürer). `FilmRef` alanları çağıranın iş parçacığında yazılır.
    Dönen: eşleşen film sayısı."""
    todo = list(refs)
    if not tmdb.enabled or not todo:
        return 0
    matched = 0

    def one(ref: FilmRef):  # noqa: ANN202
        return tmdb.search(ref.title, ref.year)

    for i, (ref, found) in enumerate(pmap(one, todo, workers, should_stop=should_stop), 1):
        if progress:
            progress(i, len(todo))
        if found and found.score >= MIN_SEARCH_CONFIDENCE:  # düşük güven yanlış film demek
            ref.tmdb_id, ref.tmdb_type = found.id, "movie"
            ref.tmdb_match, ref.tmdb_match_confidence = "search", found.score
            matched += 1
        elif found:
            ref.candidate = (found.id, found.title, found.year, found.score)
    return matched
