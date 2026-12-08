"""Letterboxd istek bütçesi + devre kesici (DB'de tutulur; restart'ta sıfırlanmaz).

- Bütçe: kayan 1 saatlik pencerede en çok `letterboxd_hourly_budget` istek (scrape, boxd.it ve
  film sayfaları dahil, her HTTP denemesi sayılır). Yetmezse scrape işi `pending` kalır.
- Devre kesici: `letterboxd_blocked` görülünce `letterboxd_breaker_minutes` boyunca hiçbir
  Letterboxd isteği atılmaz; bu sürede ZIP işleri Letterboxd'suz (cache + TMDB) yürür.
"""

from __future__ import annotations

import datetime as dt
import math
from collections.abc import Callable
from dataclasses import dataclass

from sqlalchemy import delete, extract, func, select
from sqlalchemy.orm import Session

from app.db import session_scope
from app.domain import ImportError_
from app.models import DiaryEntry, Import, LetterboxdRequest, Profile, ServiceState, utcnow

WINDOW = dt.timedelta(hours=1)
BLOCKED_KEY = "letterboxd_blocked_until"
DIARY_PAGE_SIZE = 50
DEFAULT_PAGES = 2  # önceden hiç alınmamış kullanıcı+yıl için varsayılan tahmin


class Deferred(ImportError_):
    """İstek şimdi atılamaz (bütçe dolu / devre kesici açık). Hata değil, erteleme."""

    def __init__(self, reason: str, wait_seconds: float) -> None:
        super().__init__("letterboxd_deferred", f"Letterboxd istekleri ertelendi ({reason})")
        self.reason = reason
        self.wait_seconds = wait_seconds


@dataclass(slots=True)
class QueueInfo:
    position: int
    wait_seconds: int | None
    reason: str | None  # 'budget' | 'breaker' | None
    blocked_until: dt.datetime | None


class LetterboxdBudget:
    """`RequestGate` uygulaması. Her çağrı kısa bir DB oturumu açar (SQLite WAL)."""

    def __init__(
        self,
        hourly: int,
        breaker_minutes: int,
        *,
        now: Callable[[], dt.datetime] = utcnow,
    ) -> None:
        if hourly < 1:
            raise ValueError("hourly >= 1 olmalı (scrape'i kapatmak için scrape_enabled=false)")
        self.hourly = hourly
        self.breaker = dt.timedelta(minutes=breaker_minutes)
        self._now = now

    # --- devre kesici ---
    def blocked_until(self, session: Session) -> dt.datetime | None:
        row = session.get(ServiceState, BLOCKED_KEY)
        if row is None:
            return None
        until = dt.datetime.fromisoformat(row.value)
        return until if until > self._now() else None

    def trip(self) -> None:
        until = (self._now() + self.breaker).isoformat()
        with session_scope() as s:
            row = s.get(ServiceState, BLOCKED_KEY)
            if row is None:
                s.add(ServiceState(key=BLOCKED_KEY, value=until))
            else:
                row.value = until

    # --- bütçe ---
    def _window(self, session: Session) -> list[dt.datetime]:
        since = self._now() - WINDOW
        return list(
            session.scalars(
                select(LetterboxdRequest.at)
                .where(LetterboxdRequest.at > since)
                .order_by(LetterboxdRequest.at)
            )
        )

    def used(self, session: Session) -> int:
        since = self._now() - WINDOW
        return (
            session.scalar(
                select(func.count())
                .select_from(LetterboxdRequest)
                .where(LetterboxdRequest.at > since)
            )
            or 0
        )

    def wait_for(self, session: Session, needed: int) -> float:
        """`needed` istek için pencerede yer açılana dek tahmini saniye (0 = şimdi yeter)."""
        needed = min(max(needed, 1), self.hourly)
        window = self._window(session)
        overflow = len(window) + needed - self.hourly
        if overflow <= 0:
            return 0.0
        return max(0.0, (window[overflow - 1] + WINDOW - self._now()).total_seconds())

    def seconds_until_open(self, session: Session, needed: int = 1) -> tuple[float, str | None]:
        """(bekleme sn, neden): devre kesici ve bütçeden büyüğü."""
        until = self.blocked_until(session)
        brk = (until - self._now()).total_seconds() if until else 0.0
        bud = self.wait_for(session, needed)
        if brk <= 0 and bud <= 0:
            return 0.0, None
        return (brk, "breaker") if brk >= bud else (bud, "budget")

    # --- RequestGate ---
    def before(self) -> None:
        with session_scope() as s:
            wait, reason = self.seconds_until_open(s, 1)
        if reason:
            raise Deferred(reason, wait)

    def record(self) -> None:
        with session_scope() as s:
            now = self._now()
            s.add(LetterboxdRequest(at=now))
            s.execute(delete(LetterboxdRequest).where(LetterboxdRequest.at < now - 2 * WINDOW))

    def blocked(self) -> None:
        self.trip()

    # --- iş tahmini / kuyruk ---
    def estimate_requests(self, session: Session, job: Import) -> int:
        """Scrape işi için tahmini istek: önceki alımdaki girdi sayısı / 50 sayfa (en az 1);
        daha önce alınmamışsa DEFAULT_PAGES."""
        if job.kind != "scrape":
            return 1
        n = session.scalar(
            select(func.count())
            .select_from(DiaryEntry)
            .join(Profile, Profile.id == DiaryEntry.profile_id)
            .where(
                Profile.username == (job.username or ""),
                extract("year", DiaryEntry.watched_date) == job.year,
            )
        )
        return max(1, math.ceil(n / DIARY_PAGE_SIZE)) if n else DEFAULT_PAGES

    def can_start(self, session: Session, job: Import) -> bool:
        if job.kind != "scrape":
            return True  # ZIP işi Letterboxd'suz da ilerler (kapı istek başına devreye girer)
        wait, _ = self.seconds_until_open(session, self.estimate_requests(session, job))
        return wait <= 0

    def queue_info(self, session: Session, job: Import) -> QueueInfo:
        ahead = list(
            session.scalars(
                select(Import).where(
                    Import.status.in_(("pending", "running")),
                    Import.id != job.id,
                    (Import.created_at < job.created_at)
                    | ((Import.created_at == job.created_at) & (Import.id < job.id)),
                )
            )
        )
        needed = self.estimate_requests(session, job) + sum(
            self.estimate_requests(session, j) for j in ahead if j.kind == "scrape"
        )
        wait, reason = self.seconds_until_open(session, needed)
        return QueueInfo(
            position=len(ahead) + 1,
            wait_seconds=math.ceil(wait) if reason else None,
            reason=reason,
            blocked_until=self.blocked_until(session),
        )
