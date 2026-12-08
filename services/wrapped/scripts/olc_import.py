"""ZIP import ölçümü: gerçek TMDB ile, soğuk cache'te aşama aşama süre tablosu.

Kullanım: uv run python scripts/olc_import.py <zip_yolu> [yıl] [--conc N]

- Geçici DB ve geçici poster dizini kullanır (soğuk cache; her çalıştırma sıfırdan), repoya/gerçek
  veriye dokunmaz. ZIP repo dışında tutulmalıdır.
- TMDB anahtarı `TMDB_API_KEY` ortam değişkeninden (ya da servisin .env'inden) okunur; yazdırılmaz,
  loglanmaz. Letterboxd'a HİÇ istek atılmaz (istemci kurulursa betik hata verir).
- Çıktı yalnızca sayı ve süre içerir (film adı, kullanıcı adı yok).
- `--conc N`: TMDB havuzu (varsayılan ayardaki TMDB_CONCURRENCY); 1 ile 8'i karşılaştırmak için
  iki kez çalıştırın.
"""

import logging
import os
import shutil
import sys
import tempfile
import time
import uuid
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from sqlalchemy import func, select  # noqa: E402

from app import db  # noqa: E402
from app.config import Settings  # noqa: E402
from app.models import Film, Import, Snapshot  # noqa: E402
from app.worker import Worker  # noqa: E402


def _no_letterboxd(_gate):
    raise SystemExit("HATA: ZIP akışı Letterboxd istemcisi kurmaya çalıştı (olmamalı)")


def main(argv: list[str]) -> int:
    args = [a for a in argv if not a.startswith("--")]
    conc = None
    if "--conc" in argv:
        conc = int(argv[argv.index("--conc") + 1])
        args = [a for a in args if a != str(conc)]
    if not args:
        print(__doc__)
        return 2
    zip_path = Path(args[0])
    year = int(args[1]) if len(args) > 1 else None
    key = os.environ.get("TMDB_API_KEY") or Settings().tmdb_api_key
    if not key:
        print("TMDB_API_KEY yok (ortam değişkeni ya da servis .env).")
        return 2
    logging.getLogger().setLevel(logging.WARNING)
    logging.getLogger("app").setLevel(logging.WARNING)

    tmp = Path(tempfile.mkdtemp(prefix="wrapped-olc-"))
    try:
        st = Settings(
            data_dir=str(tmp / "data"),
            poster_dir=str(tmp / "posters"),
            worker_enabled=False,
            tmdb_api_key=key,
            **({"tmdb_concurrency": conc} if conc else {}),
        )
        db.init_db(st.data_dir)
        w = Worker(st, client_factory=_no_letterboxd)
        jid = str(uuid.uuid4())
        with db.session_scope() as s:
            s.add(Snapshot(id=f"olc-{jid}", owner_token_hash="x"))  # noqa: S106
            s.flush()
            s.add(Import(id=jid, kind="zip", year=year, snapshot_id=f"olc-{jid}"))
        w.submit_zip(jid, zip_path.read_bytes())

        t0 = time.monotonic()
        w.run_job(jid)
        t_ready = time.monotonic() - t0
        with db.session_scope() as s:
            j = s.get(Import, jid)
            status, ready, err = j.status, j.ready_year, j.error_code
        if err:
            print(f"import başarısız: {err}")
            return 1
        steps = w.run_background()
        t_done = time.monotonic() - t0
        with db.session_scope() as s:
            total = s.scalar(select(func.count()).select_from(Film))
            enriched = s.scalar(
                select(func.count()).select_from(Film).where(Film.tmdb_json.is_not(None))
            )
            colored = s.scalar(
                select(func.count()).select_from(Film).where(Film.poster_colors_at.is_not(None))
            )
        print(
            f"\nTMDB_CONCURRENCY={st.tmdb_concurrency}  hazır yıl={ready}  (durum hazır anında: {status})"
        )
        print(f"{'aşama':<22}{'saniye':>9}")
        print("-" * 31)
        for stage, sec in w.timings.get(jid, {}).items():
            print(f"{stage:<22}{sec:>9.2f}")
        print("-" * 31)
        print(f"{'öncelikli yıl HAZIR':<22}{t_ready:>9.2f}")
        print(f"{'hepsi bitti (done)':<22}{t_done:>9.2f}   ({steps} arka plan parçası)")
        print(f"film: {total}  tmdb ayrıntısı: {enriched}  poster rengi: {colored}")
        return 0
    finally:
        db.dispose()
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
