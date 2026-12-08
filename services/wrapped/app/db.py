"""SQLite motoru ve oturum fabrikası."""

from __future__ import annotations

from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

from sqlalchemy import Engine, create_engine, event, inspect, text
from sqlalchemy.orm import Session, sessionmaker

from app.models import Base

_engine: Engine | None = None
_factory: sessionmaker[Session] | None = None


def init_db(data_dir: str) -> Engine:
    """Motoru kurar ve tabloları oluşturur (idempotent)."""
    global _engine, _factory
    path = Path(data_dir)
    path.mkdir(parents=True, exist_ok=True)
    engine = create_engine(f"sqlite:///{(path / 'app.db').as_posix()}")
    _install_pragmas(engine)
    Base.metadata.create_all(engine)
    _ekle_eksik_sutunlar(engine)
    _engine = engine
    _factory = sessionmaker(engine, expire_on_commit=False)
    return engine


def _ekle_eksik_sutunlar(engine: Engine) -> None:
    """Migration aracı yok: create_all var olan tabloya sütun eklemez -> eksikleri ekler.

    Yalnızca nullable sütunlar eklenir (ALTER TABLE ... ADD COLUMN); idempotent.
    """
    insp = inspect(engine)
    for tablo in Base.metadata.sorted_tables:
        if not insp.has_table(tablo.name):
            continue
        var = {c["name"] for c in insp.get_columns(tablo.name)}
        for kol in tablo.columns:
            if kol.name in var:
                continue
            if not kol.nullable or kol.primary_key:
                raise RuntimeError(f"{tablo.name}.{kol.name}: otomatik eklenemez")
            tur = kol.type.compile(dialect=engine.dialect)
            with engine.begin() as conn:
                conn.execute(text(f'ALTER TABLE "{tablo.name}" ADD COLUMN "{kol.name}" {tur}'))


def _install_pragmas(engine: Engine) -> None:
    @event.listens_for(engine, "connect")
    def _pragma(dbapi_connection, _record):  # noqa: ANN001
        cur = dbapi_connection.cursor()
        cur.execute("PRAGMA foreign_keys=ON")
        cur.execute("PRAGMA journal_mode=WAL")
        cur.execute("PRAGMA busy_timeout=5000")
        cur.close()


@contextmanager
def session_scope() -> Iterator[Session]:
    if _factory is None:
        raise RuntimeError("veritabanı başlatılmadı")
    with _factory() as session:
        try:
            yield session
            session.commit()
        except Exception:
            session.rollback()
            raise


def get_session() -> Iterator[Session]:
    """FastAPI bağımlılığı."""
    with session_scope() as session:
        yield session


def dispose() -> None:
    global _engine, _factory
    if _engine is not None:
        _engine.dispose()
    _engine = _factory = None
