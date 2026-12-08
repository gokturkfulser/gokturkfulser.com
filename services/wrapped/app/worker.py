"""Süreç içi tek worker: DB'yi kuyruk olarak kullanır, işleri sırayla yürütür.

Aşamalar (progress): diary/ZIP → TMDB eşleştirme → DB'ye yazma (85) → TMDB zenginleştirme (90-99).
Scrape işleri Letterboxd bütçesi ve devre kesiciye tabidir (app/budget.py): yer yoksa iş `pending`
kalır ve sıradaki uygun iş (ör. ZIP) çalışır.
Restart'ta `running` kalanlar `pending`e döner. ZIP içeriği yalnızca bellekte (diske yazılmaz);
restart'ta kaybolduğu için bekleyen ZIP işleri `failed`/`zip_lost` olur.
"""

from __future__ import annotations

import logging
import threading
import time
from collections.abc import Callable

from sqlalchemy import select, update

from app.budget import Deferred, LetterboxdBudget
from app.config import Settings
from app.db import session_scope
from app.domain import ImportError_, RequestGate, Source
from app.importer import (
    DbFilmCache,
    delete_snapshot,
    enrich_tmdb,
    poster_colors,
    refresh_stale_tmdb,
    write_scrape,
    write_snapshot,
)
from app.letterboxd import LetterboxdClient
from app.models import Import, utcnow
from app.posters import PosterStore
from app.sources.scrape import ScrapeSource
from app.sources.zipsource import ZipSource
from app.tmdb import TmdbClient

logger = logging.getLogger(__name__)


class Worker:
    def __init__(
        self,
        settings: Settings,
        *,
        client_factory: Callable[[RequestGate], LetterboxdClient] | None = None,
        tmdb_factory: Callable[[], TmdbClient] | None = None,
        poster_factory: Callable[[], PosterStore] | None = None,
    ) -> None:
        self.settings = settings
        self._payloads: dict[str, bytes] = {}
        self._last_refresh: float | None = None
        self._wake = threading.Event()
        self._stop = threading.Event()
        self._thread: threading.Thread | None = None
        self.budget = LetterboxdBudget(
            settings.letterboxd_hourly_budget, settings.letterboxd_breaker_minutes
        )
        self._client_factory = client_factory or (
            lambda gate: LetterboxdClient(
                settings.letterboxd_base, settings.user_agent, settings.scrape_delay, gate=gate
            )
        )
        self._tmdb_factory = tmdb_factory or (
            lambda: TmdbClient(settings.tmdb_api_key, settings.tmdb_base, settings.tmdb_delay)
        )

        self._poster_factory = poster_factory or (
            lambda: PosterStore(
                settings.poster_dir,
                settings.tmdb_image_base,
                max_age_days=settings.poster_cache_days,
            )
        )

    # --- yaşam döngüsü ---
    def start(self) -> None:
        with session_scope() as s:
            s.execute(
                update(Import)
                .where(Import.status == "running")
                .values(status="pending", progress=0)
            )
        self._thread = threading.Thread(target=self._loop, name="wrapped-worker", daemon=True)
        self._thread.start()

    def stop(self) -> None:
        self._stop.set()
        self._wake.set()
        if self._thread:
            self._thread.join(timeout=10)

    def submit_zip(self, import_id: str, data: bytes) -> None:
        self._payloads[import_id] = data
        self.wake()

    def wake(self) -> None:
        self._wake.set()

    # --- döngü ---
    def _loop(self) -> None:
        while not self._stop.is_set():
            job_id = self._next()
            if job_id is None:
                self.maybe_refresh()
                self._wake.wait(timeout=2.0)
                self._wake.clear()
                continue
            self.run_job(job_id)

    def _import_pending(self) -> bool:
        """Çalışan ya da hemen çalıştırılabilir bir import var mı (bütçe yüzünden bekleyenler
        sayılmaz: onlar yenilemeyi sonsuza dek engellerdi)."""
        with session_scope() as s:
            running = s.scalars(select(Import.id).where(Import.status == "running")).first()
        return running is not None or self._next() is not None

    def maybe_refresh(self, *, force: bool = False) -> dict[str, int] | None:
        """Günde bir, yalnızca boştayken: bayat TMDB verisini yenile/sil + eski poster dosyalarını
        sil (TMDB 6 ay kuralı). Bekleyen/çalışan import görünce bırakır."""
        st = self.settings
        now = time.monotonic()
        if (
            not force
            and self._last_refresh is not None
            and now - self._last_refresh < st.tmdb_refresh_interval_hours * 3600
        ):
            return None
        self._last_refresh = now
        tmdb = self._tmdb_factory()
        posters = self._poster_factory()
        try:
            out = refresh_stale_tmdb(
                tmdb,
                refresh_days=st.tmdb_refresh_days,
                delete_days=st.tmdb_delete_days,
                limit=st.tmdb_refresh_batch,
                should_stop=lambda: self._stop.is_set() or self._import_pending(),
            )
            out["posters_purged"] = posters.purge(st.tmdb_delete_days)
            logger.info("tmdb yenileme turu", extra=out)
            return out
        except Exception:
            logger.exception("tmdb yenileme turu başarısız")
            return None
        finally:
            tmdb.close()
            posters.close()

    def _next(self) -> str | None:
        """Sıradaki ÇALIŞTIRILABİLİR iş: bütçe/devre kesici yüzünden bekleyen scrape işleri
        atlanır (pending kalır), arkadaki ZIP işi önüne geçebilir."""
        with session_scope() as s:
            for job in s.scalars(
                select(Import)
                .where(Import.status == "pending")
                .order_by(Import.created_at, Import.id)
            ):
                if job.kind == "scrape" and not self.settings.scrape_enabled:
                    # Scrape kapalı: Letterboxd'a hiç gidilmez; iş bekleyip kullanıcıyı sonsuza dek
                    # oyalamasın diye hemen `scrape_disabled` ile sonlandırılır.
                    job.status = "failed"
                    job.stage_code = "failed"
                    job.error_code = "scrape_disabled"
                    job.finished_at = utcnow()
                    continue
                if self.budget.can_start(s, job):
                    return job.id
            return None

    def run_once(self) -> bool:
        """Test/yardımcı: sıradaki tek işi çalıştırır."""
        job_id = self._next()
        if job_id is None:
            return False
        self.run_job(job_id)
        return True

    # --- iş ---
    def _set(self, job_id: str, **values: object) -> None:
        with session_scope() as s:
            s.execute(update(Import).where(Import.id == job_id).values(**values))

    def run_job(self, job_id: str) -> None:
        with session_scope() as s:
            job = s.get(Import, job_id)
            if job is None:
                return
            kind, username, year, snapshot_id = job.kind, job.username, job.year, job.snapshot_id
        self._set(job_id, status="running", progress=1, stage_code="starting")

        def progress(
            pct: int, code: str, current: int | None = None, total: int | None = None
        ) -> None:
            self._set(
                job_id,
                progress=max(1, min(99, pct)),
                stage_code=code,
                stage_current=current,
                stage_total=total,
            )

        client = self._client_factory(self.budget)
        tmdb = self._tmdb_factory()
        try:
            source: Source
            if kind == "scrape":
                source = ScrapeSource(username or "", year or 0, client, DbFilmCache(), tmdb)
            else:
                data = self._payloads.pop(job_id, None)
                if data is None:
                    raise ImportError_("zip_lost", "payload not in memory (restart)")
                source = ZipSource(
                    data,
                    client,
                    DbFilmCache(),
                    tmdb,
                    max_files=self.settings.zip_max_files,
                    max_uncompressed=self.settings.zip_max_uncompressed,
                    resolve_years=self._resolve_years(),
                )
            result = source.fetch(progress)
            progress(85, "writing")
            with session_scope() as s:
                if kind == "scrape":
                    profile = write_scrape(s, job_id, result)
                    s.execute(
                        update(Import)
                        .where(Import.id == job_id)
                        .values(profile_id=profile.id, username=result.username)
                    )
                else:
                    write_snapshot(s, snapshot_id or "", job_id, result)
                    s.execute(
                        update(Import).where(Import.id == job_id).values(username=result.username)
                    )
            slugs = list({d.film.slug for d in result.diary})
            enrich_tmdb(tmdb, slugs, progress, 90, 95)
            posters = self._poster_factory()
            try:
                poster_colors(posters, slugs, progress, 95, 99)
            finally:
                posters.close()
            self._set(
                job_id,
                status="done",
                progress=100,
                stage_code="done",
                stage_current=None,
                stage_total=None,
                finished_at=utcnow(),
            )
        except Deferred as exc:
            # bütçe doldu / devre kesici açıldı: iş kaybolmaz, uygun olunca baştan çalışır
            logger.info("import ertelendi", extra={"reason": exc.reason, "import_id": job_id})
            self._set(job_id, status="pending", progress=0, stage_code="waiting_letterboxd")
        except ImportError_ as exc:
            logger.warning("import başarısız", extra={"code": exc.code, "import_id": job_id})
            self._fail(job_id, exc.code)
        except Exception:
            logger.exception("import beklenmedik hata", extra={"import_id": job_id})
            self._fail(job_id, "internal_error")
        finally:
            client.close()
            tmdb.close()

    def _fail(self, job_id: str, code: str) -> None:
        with session_scope() as s:
            job = s.get(Import, job_id)
            if job is not None and job.kind == "zip" and job.snapshot_id:
                # başarısız ZIP işinin boş/yarım snapshot'ı kalmaz; import kaydı hata için kalır
                snapshot_id, job.snapshot_id = job.snapshot_id, None
                s.flush()
                delete_snapshot(s, snapshot_id)
        self._set(
            job_id,
            status="failed",
            stage_code="failed",
            error_code=code,
            finished_at=utcnow(),
        )

    def _resolve_years(self) -> set[int]:
        raw = self.settings.zip_resolve_years.strip()
        if raw:
            return {int(x) for x in raw.split(",") if x.strip().isdigit()}
        now = utcnow().year
        return {now, now - 1}
