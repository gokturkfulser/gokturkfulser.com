"""Alembic ortamı: motor `app.migrate` tarafından verilir (config.attributes["connection"])."""

from alembic import context

from app.models import Base

target_metadata = Base.metadata


def run_migrations_online() -> None:
    connection = context.config.attributes["connection"]
    context.configure(
        connection=connection,
        target_metadata=target_metadata,
        render_as_batch=True,  # SQLite: ALTER yerine tablo yeniden kurma (batch)
        compare_type=True,
    )
    with context.begin_transaction():
        context.run_migrations()


run_migrations_online()
