"""Sahte (gecikmeli) TMDB ile import süresi karşılaştırması; gerçek ağ yok.

Kullanım: uv run python scripts/benchmark_import.py [film_sayisi=150] [gecikme_ms=80]

Aynı sentetik ZIP (öncelikli yılda N film, başka yılda N/2 film, watchlist'te N/3 film) üç ayarla:
  A) TMDB_CONCURRENCY=1  : sıralı; "hazır" öncelikli yıl bitince, "done" tümü bitince
  B) TMDB_CONCURRENCY=8  : havuzlu
Her TMDB isteği ve her poster indirme `gecikme_ms` bekler (gerçek ağ gecikmesi yerine).
Eski akışın (boxd.it + film sayfası, 1,1 sn aralık) süresi ölçülemez: tahmini sonda yazılır.
"""

import sys
import tempfile
import time
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app import db  # noqa: E402
from app.config import Settings  # noqa: E402
from app.models import Import  # noqa: E402
from app.worker import Worker  # noqa: E402
from tests.test_import_hizli import FakeTmdb, big_zip, poster_store, queue_zip  # noqa: E402


def run(conc: int, n: int, delay: float) -> dict[str, float]:
    tmp = Path(tempfile.mkdtemp(prefix="wrapped-bench-"))
    db.init_db(str(tmp / "db"))
    try:
        data, ids = big_zip(focus=n, other=n // 2, wl=n // 3)
        fake = FakeTmdb(ids, delay=delay)
        st = Settings(data_dir="x", worker_enabled=False, tmdb_api_key="k", tmdb_concurrency=conc)

        def no_lb(_):
            raise SystemExit("Letterboxd çağrıldı")

        w = Worker(
            st,
            client_factory=no_lb,
            tmdb_factory=lambda: fake.client(delay=0.0),
            poster_factory=lambda: poster_store(tmp, delay=delay),
        )
        jid = queue_zip(w, data)
        t0 = time.monotonic()
        w.run_job(jid)
        ready = time.monotonic() - t0
        w.run_background()
        done = time.monotonic() - t0
        with db.session_scope() as s:
            assert s.get(Import, jid).status == "done"
        return {"ready": ready, "done": done, "tmdb": len(fake.calls)}
    finally:
        db.dispose()


if __name__ == "__main__":
    n = int(sys.argv[1]) if len(sys.argv) > 1 else 150
    delay = (int(sys.argv[2]) if len(sys.argv) > 2 else 80) / 1000
    print(f"{n} film (+{n // 2} başka yıl, +{n // 3} watchlist), istek başı {delay * 1000:.0f} ms")
    print(f"{'ayar':<20}{'hazır (sn)':>12}{'done (sn)':>12}{'TMDB isteği':>13}")
    for conc in (1, 8):
        r = run(conc, n, delay)
        print(
            f"{'TMDB_CONCURRENCY=' + str(conc):<20}{r['ready']:>12.1f}{r['done']:>12.1f}{r['tmdb']:>13}"
        )
    est = (n * 1.1) * 2  # boxd.it + film sayfası, scrape_delay 1.1 sn, yalnızca öncelikli yıl
    print(
        f"\neski akış tahmini (ölçülmedi): yalnızca {n} filmlik yıl için ~{est:.0f} sn Letterboxd beklemesi"
    )
