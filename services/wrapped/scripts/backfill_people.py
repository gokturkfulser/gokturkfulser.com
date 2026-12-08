"""Kişi verisi backfill'i (elle): tmdb_json'unda `cast_people` olmayan filmleri TMDB'den yeniden
çekip `people` tablosunu doldurur. Servis worker'ı bunu zaten arka planda yapar
(`PEOPLE_BACKFILL_ENABLED`); bu betik hemen/toplu çalıştırmak ve doluluğu görmek içindir.

Kullanım: uv run python scripts/backfill_people.py [--dry-run] [--limit N] [--conc N] [--ozet]

- DB: servisin `DATA_DIR`'i (ortam değişkeni ya da .env; varsayılan ./data). Betik imaja
  girmez (imajda yalnızca `app/` var): sunucuda iş worker'ın otomatik backfill'idir; bu betik yerel
  DB için (ya da DB'yi yerele kopyalayıp doluluğu görmek için).
- `--dry-run`: TMDB'ye istek atmaz, yalnızca kaç film eksik olduğunu yazar.
- `--ozet`: yalnızca doluluk (film/kişi/portre sayıları), istek yok.
- Letterboxd'a HİÇ istek atılmaz. Çıktı yalnızca sayı içerir (kişi/film adı yok).
"""

import sys
import time
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app import db  # noqa: E402
from app.config import Settings  # noqa: E402
from app.importer import backfill_people, people_backfill_ozeti  # noqa: E402
from app.tmdb import TmdbClient  # noqa: E402


def _arg(argv: list[str], ad: str) -> int | None:
    return int(argv[argv.index(ad) + 1]) if ad in argv else None


def main(argv: list[str]) -> int:
    st = Settings()
    db.init_db(st.data_dir)
    try:
        if "--ozet" in argv:
            print(people_backfill_ozeti())
            return 0
        dry = "--dry-run" in argv
        limit = _arg(argv, "--limit")
        conc = _arg(argv, "--conc") or st.tmdb_concurrency
        if not dry and not st.tmdb_api_key:
            print("TMDB_API_KEY yok (ortam değişkeni ya da servis .env).")
            return 2
        print("önce:", people_backfill_ozeti())
        tmdb = TmdbClient(st.tmdb_api_key, st.tmdb_base, st.tmdb_delay)
        t0 = time.monotonic()
        try:
            out = backfill_people(tmdb, limit=limit, workers=conc, dry_run=dry)
        finally:
            tmdb.close()
        print(f"sonuç: {out}  ({time.monotonic() - t0:.1f} sn, TMDB_CONCURRENCY={conc})")
        print("sonra:", people_backfill_ozeti())
        return 0
    finally:
        db.dispose()


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
