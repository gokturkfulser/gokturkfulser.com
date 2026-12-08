"""Alembic'i programdan çalıştırır (ayrı alembic.ini yok; betikler `app/migrations/`ta).

Konteyner başlarken `upgrade_to_head` çağrılır; başarısızsa süreç çıkar (API/worker açılmaz).
Elle: `python -m app.migrate upgrade|stamp|current|check|diff`.
"""

from __future__ import annotations

import sys
from pathlib import Path

from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.config import Config
from alembic.runtime.migration import MigrationContext
from alembic.script import ScriptDirectory
from sqlalchemy import Engine, inspect

BASELINE = "0001"


def _config(connection) -> Config:  # noqa: ANN001
    cfg = Config()
    cfg.set_main_option("script_location", str(Path(__file__).parent / "migrations"))
    cfg.attributes["connection"] = connection
    return cfg


def upgrade_to_head(engine: Engine) -> None:
    """Boş DB'yi baştan kurar, eski revizyondakini yükseltir. Tabloları olup alembic_version'ı
    olmayan (damgalanmamış) DB'de baseline CREATE TABLE'da hata verir: önce `stamp` gerekir."""
    with engine.begin() as conn:
        command.upgrade(_config(conn), "head")


def stamp(engine: Engine, revision: str = BASELINE) -> None:
    """Var olan (şeması baseline ile aynı) DB'yi veriye dokunmadan revizyona damgalar."""
    with engine.begin() as conn:
        command.stamp(_config(conn), revision)


def current(engine: Engine) -> str | None:
    with engine.connect() as conn:
        return MigrationContext.configure(conn).get_current_revision()


def head() -> str | None:
    cfg = Config()
    cfg.set_main_option("script_location", str(Path(__file__).parent / "migrations"))
    return ScriptDirectory.from_config(cfg).get_current_head()


def schema_diff(engine: Engine) -> list:
    """Modeller ile gerçek DB şeması arasındaki fark (boş liste = aynı). Damgalamadan önce
    canlı DB'nin kopyasında çalıştırılır: baseline'ın gerçek şemaya uyduğunu doğrular."""
    from app.models import Base

    with engine.connect() as conn:
        ctx = MigrationContext.configure(conn, opts={"compare_type": True, "render_as_batch": True})
        return compare_metadata(ctx, Base.metadata)


def has_user_tables(engine: Engine) -> bool:
    return bool(set(inspect(engine).get_table_names()) - {"alembic_version"})


def main(argv: list[str]) -> int:
    from app.config import get_settings
    from app.db import make_engine

    engine = make_engine(get_settings().data_dir)
    cmd = argv[0] if argv else "current"
    if cmd == "upgrade":
        upgrade_to_head(engine)
    elif cmd == "stamp":
        stamp(engine, argv[1] if len(argv) > 1 else BASELINE)
    elif cmd == "diff":
        diff = schema_diff(engine)
        for d in diff:
            print(d)
        print("schema matches models" if not diff else f"{len(diff)} differences")
        return 1 if diff else 0
    elif cmd == "check":
        return 0 if current(engine) == head() else 1
    print(f"current={current(engine)} head={head()}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
