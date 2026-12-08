"""Alembic: boş DB modellerle birebir kurulur; damgasız eski şema veri kaybetmeden damgalanır."""

import sqlite3

import pytest
from sqlalchemy import text

from app import migrate
from app.db import make_engine


def test_bos_db_upgrade_modellerle_ayni(tmp_path):
    engine = make_engine(str(tmp_path))
    migrate.upgrade_to_head(engine)
    assert migrate.current(engine) == migrate.head()
    assert migrate.schema_diff(engine) == []  # autogenerate boş: modeller == migration şeması
    engine.dispose()


def _eski_db(tmp_path):
    """Alembic öncesi canlı DB: baseline şeması + veri, alembic_version yok, review_text dolu."""
    engine = make_engine(str(tmp_path))
    with engine.begin() as conn:
        from alembic import command

        command.upgrade(migrate._config(conn), "0001")
    with engine.begin() as conn:
        conn.execute(
            text(
                "INSERT INTO snapshots (id, owner_token_hash, created_at) "
                "VALUES ('s1','h',CURRENT_TIMESTAMP)"
            )
        )
        conn.execute(text("INSERT INTO films (letterboxd_slug, title) VALUES ('f','Film')"))
        conn.execute(
            text(
                "INSERT INTO diary_entries (snapshot_id, film_slug, watched_date, rewatch, "
                "has_review, review_text, tags, source) "
                "VALUES ('s1','f','2026-01-01',0,1,'gizli yorum','[]','zip')"
            )
        )
        conn.execute(text("DROP TABLE alembic_version"))
    return engine


def test_damgasiz_db_upgrade_basarisiz_olur(tmp_path):
    engine = _eski_db(tmp_path)
    with pytest.raises(Exception, match="already exists"):
        migrate.upgrade_to_head(engine)
    engine.dispose()


def test_stamp_sonra_upgrade_veri_kaybetmez(tmp_path):
    engine = _eski_db(tmp_path)
    migrate.stamp(engine)
    assert migrate.current(engine) == "0001"
    migrate.upgrade_to_head(engine)
    assert migrate.current(engine) == migrate.head()
    with engine.connect() as conn:
        n = conn.execute(text("SELECT count(*) FROM diary_entries")).scalar()
        assert n == 1
        assert conn.execute(text("SELECT title FROM films")).scalar() == "Film"
    engine.dispose()
    raw = sqlite3.connect(tmp_path / "app.db")
    cols = [r[1] for r in raw.execute("PRAGMA table_info(diary_entries)")]
    raw.close()
    assert "review_text" not in cols
