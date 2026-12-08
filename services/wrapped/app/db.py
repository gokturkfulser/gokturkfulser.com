"""SQLite motoru ve oturum fabrikası."""

from __future__ import annotations

from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

from sqlalchemy import Engine, create_engine, event
from sqlalchemy.orm import Session, sessionmaker

_engine: Engine | None = None
_factory: sessionmaker[Session] | None = None


def make_engine(data_dir: str) -> Engine:
    path = Path(data_dir)
    path.mkdir(parents=True, exist_ok=True)
    # Havuz iş parçacığı sayısından (anyio 40 + worker) büyük olmalı: istek boyunca oturum tutan
    # uçlar (örn. OG çizimini bekleyen) havuzu tüketirse diğer tüm istekler 30 sn sonra 500 alır.
    engine = create_engine(
        f"sqlite:///{(path / 'app.db').as_posix()}", pool_size=64, max_overflow=0, pool_timeout=30
    )
    _install_pragmas(engine)
    return engine


def init_db(data_dir: str, *, migrate: bool = True) -> Engine:
    """Motoru kurar ve Alembic ile şemayı `head`e getirir. Migration başarısızsa istisna fırlar
    (lifespan düşer, süreç çıkar; API/worker açılmaz)."""
    global _engine, _factory
    engine = make_engine(data_dir)
    if migrate:
        from app.migrate import upgrade_to_head

        upgrade_to_head(engine)
    _engine = engine
    _factory = sessionmaker(engine, expire_on_commit=False)
    return engine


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
