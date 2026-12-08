"""Sınırlı iş parçacığı havuzu: TMDB istekleri, poster indirme ve renk analizi için.

İş parçacıklarında yalnızca ağ/CPU işi yapılır; DB yazımı çağıranın iş parçacığında (sonuçlar
geldikçe) yapılır, böylece SQLite yazma çakışması olmaz. Tek çalışanda (workers=1) havuz kurulmaz,
sıralı çalışır (sıra ve davranış eskisiyle aynı).
"""

from __future__ import annotations

import logging
from collections.abc import Callable, Iterable, Iterator
from concurrent.futures import FIRST_COMPLETED, Future, ThreadPoolExecutor, wait

logger = logging.getLogger(__name__)


def pmap[T, R](
    fn: Callable[[T], R],
    items: Iterable[T],
    workers: int,
    *,
    should_stop: Callable[[], bool] | None = None,
) -> Iterator[tuple[T, R | None]]:
    """`fn`'i öğelere havuzda uygular; (öğe, sonuç) çiftlerini TAMAMLANMA sırasıyla verir.

    `fn` istisna fırlatırsa sonuç None'dır (istisna loglanır, diğer öğeler sürer). `should_stop`
    gerçekse yeni öğe verilmez (çalışanlar biter, kalanlar atlanır). En çok `workers` iş uçuşta.
    """
    seq = list(items)
    if workers <= 1 or len(seq) <= 1:
        for item in seq:
            if should_stop and should_stop():
                return
            try:
                yield item, fn(item)
            except Exception:
                logger.exception("havuz işi hatası")
                yield item, None
        return
    it = iter(seq)
    with ThreadPoolExecutor(max_workers=workers, thread_name_prefix="wrapped-pool") as ex:
        live: dict[Future[R], T] = {}

        def fill() -> None:
            while len(live) < workers and not (should_stop and should_stop()):
                try:
                    item = next(it)
                except StopIteration:
                    return
                live[ex.submit(fn, item)] = item

        fill()
        while live:
            done, _ = wait(live, return_when=FIRST_COMPLETED)
            for fut in done:
                item = live.pop(fut)
                try:
                    out: R | None = fut.result()
                except Exception:
                    logger.exception("havuz işi hatası")
                    out = None
                yield item, out
            fill()
