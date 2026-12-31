"""İşletme sayaçları (kişisel veri yok): bugün/toplam import, başarı/başarısız, ortalama süre.

HTTP: `GET /stats/summary` (STATS_TOKEN ile, bkz. main.py). Sunucu içinden, ağsız:
`docker compose exec wrapped python -m app.summary`.
"""

from __future__ import annotations

import json

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import ImportDaily, utcnow


def _blok(ok: int, failed: int, seconds: float, films: int) -> dict[str, float | int]:
    return {
        "imports": ok + failed,
        "ok": ok,
        "failed": failed,
        "avg_duration_s": round(seconds / ok, 2) if ok else 0,
        "films": films,
    }


def summary(session: Session) -> dict[str, object]:
    bugun = utcnow().date()
    ok, failed, seconds, films = session.execute(
        select(
            func.coalesce(func.sum(ImportDaily.ok), 0),
            func.coalesce(func.sum(ImportDaily.failed), 0),
            func.coalesce(func.sum(ImportDaily.seconds), 0.0),
            func.coalesce(func.sum(ImportDaily.films), 0),
        )
    ).one()
    t = session.get(ImportDaily, bugun)
    return {
        "today": _blok(t.ok, t.failed, t.seconds, t.films) if t else _blok(0, 0, 0.0, 0),
        "total": _blok(int(ok), int(failed), float(seconds), int(films)),
    }


def public_usage(session: Session, esik: int) -> dict[str, int] | None:
    """Ana sayfa sayacı: başarılı import (hikâye) ve günlüğe girilen film toplamı; eşik aşılmadıysa
    None (küçük sayı dışarı verilmez). Import sayısıdır, tekil kişi sayısı DEĞİL."""
    ok, films = session.execute(
        select(
            func.coalesce(func.sum(ImportDaily.ok), 0),
            func.coalesce(func.sum(ImportDaily.films), 0),
        )
    ).one()
    return {"stories": int(ok), "films": int(films)} if ok > esik else None


def main() -> None:
    from app import db
    from app.config import get_settings

    db.init_db(get_settings().data_dir, migrate=False)
    with db.session_scope() as s:
        print(json.dumps(summary(s), indent=2))  # noqa: T201


if __name__ == "__main__":
    main()
