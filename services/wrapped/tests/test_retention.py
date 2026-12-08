import datetime as dt

from app import db
from app.models import DiaryEntry, Film, Snapshot, utcnow
from app.worker import Worker
from tests.helpers import settings

HASH_OZETI = "h"


def test_retention_eski_snapshotlari_siler(database):
    eski = utcnow() - dt.timedelta(days=121)
    with db.session_scope() as s:
        s.add(Film(letterboxd_slug="f", title="F"))
        for sid, at in (("eski", eski), ("yeni", utcnow())):
            s.add(Snapshot(id=sid, owner_token_hash=HASH_OZETI, created_at=at))
            s.flush()
            s.add(
                DiaryEntry(
                    snapshot_id=sid,
                    film_slug="f",
                    watched_date=dt.date(2026, 1, 1),
                    rewatch=False,
                    tags=[],
                    source="zip",
                )
            )
    w = Worker(settings(snapshot_retention_days=120))
    assert w.maybe_retention(force=True) == 1
    with db.session_scope() as s:
        assert {x.id for x in s.query(Snapshot)} == {"yeni"}
        assert s.query(DiaryEntry).count() == 1  # eski snapshot'ın günlüğü de gitti
        assert s.query(Film).count() == 1  # film önbelleği kişisel veri değil: kalır
    assert w.maybe_retention() is None  # günde bir
