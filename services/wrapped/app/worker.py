"""Süreç içi tek worker: DB'yi kuyruk olarak kullanır, işleri sırayla yürütür.

Scrape: diary → TMDB eşleştirme → DB'ye yazma (85) → TMDB zenginleştirme (90-99).
Scrape işleri Letterboxd bütçesi ve devre kesiciye tabidir (app/budget.py): yer yoksa iş `pending`
kalır ve sıradaki uygun iş (ör. ZIP) çalışır.

ZIP (Letterboxd'a HİÇ istek yok; ayrıntı `sources/zipsource.py`) iki aşamalıdır:
1. Öncelikli: ZIP okunur, cache çözümü yapılır, öncelikli yılın (istenen yıl, yoksa en son yıl)
   filmleri TMDB'de aranır; her şey DB'ye yazılır; o yılın filmleri zenginleştirilir ve poster
   renkleri çıkarılır. Bitince `ready_year` dolar (status hâlâ `running`: story açılabilir).
2. Arka plan: diğer yıllar + watchlist küçük parçalar halinde (arama → zenginleştirme → poster
   rengi) düşük öncelikle sürer; her parçadan sonra döngü yeni bekleyen import olup olmadığına bakar
   (yeni iş her zaman önce çalışır). Bitince `done`.

Restart'ta `running` kalanlar `pending`e döner (ZIP işi `ready_year` almışsa `done` sayılır: veri
yazılmıştır, kalan arka plan işi kaybolur). ZIP içeriği yalnızca bellekte (diske yazılmaz);
restart'ta kaybolduğu için bekleyen ZIP işleri `failed`/`zip_lost` olur.
"""

from __future__ import annotations

import datetime as dt
import logging
import threading
import time
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from dataclasses import dataclass

from sqlalchemy import select, update

from app.budget import Deferred, LetterboxdBudget
from app.config import Settings
from app.db import session_scope
from app.domain import ImportError_, RequestGate, Source
from app.importer import (
    DbFilmCache,
    backfill_people,
    delete_snapshot,
    enrich_tmdb,
    poster_colors,
    refresh_stale_tmdb,
    store_matches,
    write_scrape,
    write_snapshot,
)
from app.letterboxd import LetterboxdClient
from app.matching import search_match
from app.models import Import, ImportDaily, Snapshot, utcnow
from app.posters import PortreStore, PosterStore
from app.sources.scrape import ScrapeSource
from app.sources.zipsource import ZipSource
from app.summary import add_year_films
from app.tmdb import TmdbClient

logger = logging.getLogger(__name__)

ARKA_PLAN_PARCA = (
    25  # arka planda bir adımda işlenen film sayısı (yeni import en çok bir adım bekler)
)


@dataclass
class _Arka:
    """Bir ZIP işinin arka plan işi: `steps` her `next()`te bir parça işler, yüzdeyi verir."""

    job_id: str
    steps: Iterator[int]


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
        self._background: list[_Arka] = []
        # job_id -> {aşama: saniye}; yalnızca log/ölçüm (scripts/olc_import.py). Son 50 iş tutulur.
        self.timings: dict[str, dict[str, float]] = {}
        self._last_refresh: float | None = None
        self._last_people: float | None = None
        # açılıştan ~5 dk sonra ilk tur, sonra günde bir
        self._last_retention: float | None = time.monotonic() - 86400 + 300
        # açılışta hemen değil: API/healthcheck ısınsın diye ilk tur gecikmeli başlar
        self._people_not_before = time.monotonic() + settings.people_backfill_initial_delay_seconds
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
            # arka planı kaybolan ama öncelikli yılı hazır ZIP işi: veri yazılmış, done sayılır
            s.execute(
                update(Import)
                .where(Import.status == "running", Import.ready_year.is_not(None))
                .values(
                    status="done",
                    progress=100,
                    stage_code="done",
                    stage_current=None,
                    stage_total=None,
                    finished_at=utcnow(),
                )
            )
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

    def zip_queue_len(self) -> int:
        """Henüz işlenmeyip bellekte bekleyen ZIP sayısı (RAM'i tutan tek şey bu)."""
        return len(self._payloads)

    def wake(self) -> None:
        self._wake.set()

    # --- döngü ---
    def _loop(self) -> None:
        while not self._stop.is_set():
            if self.tick():
                continue
            self.maybe_refresh()
            self.maybe_retention()
            self.maybe_backfill_people()
            self._wake.wait(timeout=2.0)
            self._wake.clear()

    def tick(self) -> bool:
        """Döngünün bir turu: önce bekleyen import (her zaman öncelikli), yoksa bir arka plan
        parçası. İş yaptıysa True."""
        job_id = self._next()
        if job_id is not None:
            self.run_job(job_id)
            return True
        return self.background_step()

    def _import_pending(self) -> bool:
        """Çalışan ya da hemen çalıştırılabilir bir import var mı (bütçe yüzünden bekleyenler
        sayılmaz: onlar yenilemeyi sonsuza dek engellerdi)."""
        with session_scope() as s:
            running = s.scalars(select(Import.id).where(Import.status == "running")).first()
        return running is not None or bool(self._background) or self._next() is not None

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
            portreler = PortreStore(st.poster_dir, st.tmdb_image_base)
            try:
                out["portraits_purged"] = portreler.purge(st.tmdb_delete_days)
            finally:
                portreler.close()
            logger.info("tmdb yenileme turu", extra=out)
            return out
        except Exception:
            logger.exception("tmdb yenileme turu başarısız")
            return None
        finally:
            tmdb.close()
            posters.close()

    def maybe_backfill_people(self, *, force: bool = False) -> dict[str, int] | None:
        """Düşük öncelik: kişi verisi (director_people/cast_people) olmayan eski filmler için
        TMDB'yi partiler halinde yeniden çeker. Yalnızca boştayken; import görünce bırakır; bir tur
        ilerleme kaydettiyse hemen sonraki tur; eksik kalmadıysa ya da tur başarısızsa
        `people_backfill_interval_minutes` sonra (eksik yoksa TMDB isteği yok, tek SQL sorgusu)."""
        st = self.settings
        if not st.people_backfill_enabled or not st.tmdb_api_key:
            return None
        now = time.monotonic()
        if not force and now < self._people_not_before:
            return None
        if (
            not force
            and self._last_people is not None
            and now - self._last_people < st.people_backfill_interval_minutes * 60
        ):
            return None
        self._last_people = now
        tmdb = self._tmdb_factory()
        try:
            out = backfill_people(
                tmdb,
                limit=st.people_backfill_batch,
                workers=st.people_backfill_workers,
                should_stop=lambda: self._stop.is_set() or self._import_pending(),
            )
            if out["todo"]:
                logger.info("people backfill turu", extra=out)
                if out["updated"] + out["not_found"] > 0:
                    self._last_people = None  # iş sürüyor: duraklayıp sonraki tur
                    self._people_not_before = time.monotonic() + st.people_backfill_pause_seconds
            return out
        except Exception:
            logger.exception("people backfill turu başarısız")
            return None
        finally:
            tmdb.close()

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
        """Test/yardımcı: sıradaki tek işi (arka planı dahil, hepsini) çalıştırır."""
        job_id = self._next()
        if job_id is None:
            return False
        self.run_job(job_id)
        self.run_background()
        return True

    def run_background(self) -> int:
        """Bekleyen tüm arka plan adımlarını bitirir (test/yardımcı). Dönen: çalışan adım sayısı."""
        n = 0
        while self.background_step():
            n += 1
        return n

    @contextmanager
    def _timed(self, job_id: str, stage: str) -> Iterator[None]:
        t0 = time.monotonic()
        try:
            yield
        finally:
            sec = time.monotonic() - t0
            t = self.timings.setdefault(job_id, {})
            t[stage] = t.get(stage, 0.0) + sec
            while len(self.timings) > 50:
                self.timings.pop(next(iter(self.timings)))
            logger.info(
                "import aşaması",
                extra={"import_id": job_id, "stage": stage, "seconds": round(sec, 2)},
            )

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
        conc = self.settings.tmdb_concurrency
        t_basla = time.monotonic()
        film_sayisi = 0
        yil_filmi = 0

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

        # Letterboxd istemcisi yalnızca scrape'te (ve eski ZIP_LETTERBOXD_RESOLVE modunda) kurulur:
        # varsayılan ZIP akışı Letterboxd'a hiç gitmez.
        resolve = self.settings.zip_letterboxd_resolve
        client = self._client_factory(self.budget) if kind == "scrape" or resolve else None
        tmdb = self._tmdb_factory()
        try:
            source: Source
            if kind == "scrape":
                assert client is not None  # noqa: S101
                source = ScrapeSource(
                    username or "", year or 0, client, DbFilmCache(), tmdb, concurrency=conc
                )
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
                    letterboxd_resolve=resolve,
                    focus_year=year,
                    concurrency=conc,
                )
            with self._timed(job_id, "fetch_match"):
                result = source.fetch(progress)
            if isinstance(source, ZipSource):
                for stage, sec in source.timings.items():
                    self.timings.setdefault(job_id, {})[f"  {stage}"] = sec
            film_sayisi = len(result.diary)
            yil_filmi = sum(d.watched_date.year == self.settings.usage_year for d in result.diary)
            progress(40 if kind == "zip" else 85, "writing")
            with self._timed(job_id, "write_db"), session_scope() as s:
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
            if isinstance(source, ZipSource):
                slugs = source.focus_slugs(result, source.ready_year or 0)
                lo, hi = (45, 70), (70, 98)
            else:
                slugs = list({d.film.slug for d in result.diary})
                lo, hi = (90, 95), (95, 99)
            with self._timed(job_id, "tmdb_enrich"):
                enrich_tmdb(tmdb, slugs, progress, *lo, workers=conc)
            posters = self._poster_factory()
            try:
                with self._timed(job_id, "poster_colors"):
                    poster_colors(posters, slugs, progress, *hi, workers=conc)
            finally:
                posters.close()
            self._ozet(job_id, kind, t_basla, film_sayisi, tmdb.requests, "ok", None, yil_filmi)
            if isinstance(source, ZipSource):
                self._zip_ready(job_id, source)
            else:
                self._done(job_id)
        except Deferred as exc:
            # bütçe doldu / devre kesici açıldı: iş kaybolmaz, uygun olunca baştan çalışır
            logger.info("import ertelendi", extra={"reason": exc.reason, "import_id": job_id})
            self._set(job_id, status="pending", progress=0, stage_code="waiting_letterboxd")
        except ImportError_ as exc:
            logger.warning("import başarısız", extra={"code": exc.code, "import_id": job_id})
            self._ozet(job_id, kind, t_basla, film_sayisi, tmdb.requests, "failed", exc.code)
            self._fail(job_id, exc.code)
        except Exception:
            logger.exception("import beklenmedik hata", extra={"import_id": job_id})
            self._ozet(
                job_id, kind, t_basla, film_sayisi, tmdb.requests, "failed", "internal_error"
            )
            self._fail(job_id, "internal_error")
        finally:
            if client is not None:
                client.close()
            tmdb.close()

    def _ozet(
        self,
        job_id: str,
        kind: str,
        t_basla: float,
        films: int,
        tmdb_requests: int,
        sonuc: str,
        error_code: str | None,
        yil_filmi: int = 0,
    ) -> None:
        """Import başına TEK JSON özet satırı + günlük sayaç. Kullanıcı adı/dosya adı asla yazılmaz.
        `duration_s` öncelikli aşamanın (ZIP'te ready_year'a kadar) süresidir."""
        sure = round(time.monotonic() - t_basla, 2)
        logger.info(
            "import ozeti",
            extra={
                "import_id": job_id,
                "kind": kind,
                "duration_s": sure,
                "films": films,
                "result": sonuc,
                "error_code": error_code,
                "tmdb_requests": tmdb_requests,
            },
        )
        try:
            with session_scope() as s:
                gun = utcnow().date()
                row = s.get(ImportDaily, gun)
                if row is None:
                    row = ImportDaily(day=gun, ok=0, failed=0, seconds=0.0, films=0)
                    s.add(row)
                if sonuc == "ok":
                    row.ok += 1
                    row.seconds += sure
                    row.films += films
                    add_year_films(s, self.settings.usage_year, yil_filmi)
                else:
                    row.failed += 1
        except Exception:
            logger.exception("günlük sayaç yazılamadı")

    def maybe_retention(self, *, force: bool = False) -> int | None:
        """Günde bir: `snapshot_retention_days`ten eski snapshot'ları (ve bağlı kayıtları) siler.
        Küçük partiler halinde, her parti ayrı transaction (yazma kilidi kısa tutulur)."""
        st = self.settings
        now = time.monotonic()
        if not force and self._last_retention is not None and now - self._last_retention < 86400:
            return None
        self._last_retention = now
        silinen = 0
        try:
            sinir = utcnow() - dt.timedelta(days=st.snapshot_retention_days)
            while not self._stop.is_set():
                with session_scope() as s:
                    ids = list(
                        s.scalars(select(Snapshot.id).where(Snapshot.created_at < sinir).limit(20))
                    )
                    for sid in ids:
                        delete_snapshot(s, sid)
                if not ids:
                    break
                silinen += len(ids)
                time.sleep(0.05)
            if silinen:
                logger.info("retention: eski snapshot'lar silindi", extra={"deleted": silinen})
        except Exception:
            logger.exception("retention turu başarısız")
        return silinen

    def _done(self, job_id: str) -> None:
        self._set(
            job_id,
            status="done",
            progress=100,
            stage_code="done",
            stage_current=None,
            stage_total=None,
            finished_at=utcnow(),
        )

    def _zip_ready(self, job_id: str, source: ZipSource) -> None:
        """Öncelikli yıl hazır: `ready_year` yazılır; arka plan işi kuyruğa girer (yoksa done)."""
        refs = source.background_refs
        values: dict[str, object] = {"ready_year": source.ready_year}
        if not refs:
            self._set(job_id, **values, background_progress=100)
            self._done(job_id)
            return
        self._set(
            job_id,
            **values,
            progress=99,
            stage_code="background",
            stage_current=0,
            stage_total=-(-len(refs) // ARKA_PLAN_PARCA),
            background_progress=0,
        )
        self._background.append(_Arka(job_id, self._zip_background(job_id, refs)))

    # --- arka plan ---
    def background_step(self) -> bool:
        """Bir arka plan parçası işler; iş yoksa False. Yeni bekleyen import önce çalışsın diye
        her parçadan sonra döngü `_next()`e bakar."""
        if not self._background:
            return False
        job = self._background[0]
        try:
            next(job.steps)
            self._background.append(self._background.pop(0))  # sıradaki işe geç (round robin)
        except StopIteration:
            self._background.pop(0)
            self._set(job.job_id, background_progress=100)
            self._done(job.job_id)
        except Exception:
            # veri öncelikli yıl için zaten yazıldı; arka plan hatası importu başarısız yapmaz
            logger.exception("arka plan işi hatası", extra={"import_id": job.job_id})
            self._background.pop(0)
            self._set(job.job_id, background_progress=100)
            self._done(job.job_id)
        return True

    def _zip_background(self, job_id: str, refs: list) -> Iterator[int]:  # noqa: ANN001
        """Diğer yıllar + watchlist: parça parça arama → zenginleştirme → poster rengi."""
        conc = self.settings.tmdb_concurrency
        tmdb = self._tmdb_factory()
        posters = self._poster_factory()
        chunks = [refs[i : i + ARKA_PLAN_PARCA] for i in range(0, len(refs), ARKA_PLAN_PARCA)]
        try:
            for i, chunk in enumerate(chunks, 1):
                with self._timed(job_id, "arka_plan"):
                    todo = [r for r in chunk if not r.tmdb_id]
                    search_match(todo, tmdb, conc, should_stop=self._stop.is_set)
                    store_matches(todo)
                    slugs = list({r.slug for r in chunk})
                    noop: Callable[..., None] = lambda *_a, **_k: None  # noqa: E731
                    enrich_tmdb(
                        tmdb, slugs, noop, 0, 1, workers=conc, should_stop=self._stop.is_set
                    )
                    poster_colors(
                        posters, slugs, noop, 0, 1, workers=conc, should_stop=self._stop.is_set
                    )
                pct = min(99, 100 * i // len(chunks))
                self._set(
                    job_id,
                    background_progress=pct,
                    stage_code="background",
                    stage_current=i,
                    stage_total=len(chunks),
                )
                yield pct
        finally:
            tmdb.close()
            posters.close()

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
