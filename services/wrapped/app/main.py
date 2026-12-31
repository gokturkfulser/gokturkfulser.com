import asyncio
import datetime as dt
import hashlib
import hmac
import logging
import re
import secrets
import threading
import uuid
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from sqlalchemy import extract, select, text
from sqlalchemy.orm import Session

from app import db, og
from app.config import get_settings
from app.importer import delete_snapshot
from app.logging import configure_logging
from app.models import (
    DiaryEntry,
    Film,
    Import,
    Person,
    Profile,
    Snapshot,
    WatchlistItem,
    utcnow,
)
from app.og_cache import OgDiskCache
from app.posters import BOYUTLAR, PORTRE_BOYUTLAR, PortreStore, PosterStore
from app.ratelimit import RateLimiter, client_ip
from app.schemas import (
    DiaryItem,
    FilmInfo,
    ImportStatus,
    PersonRef,
    ScrapeRequest,
    TmdbCandidate,
    WatchlistEntry,
    YearCounts,
    YearData,
    ZipImportCreated,
)
from app.stats import compute as compute_stats
from app.stats.modeller import Stats
from app.summary import init_year_films, public_usage
from app.summary import summary as summarize
from app.worker import Worker

settings = get_settings()
configure_logging(settings.log_level)
logger = logging.getLogger(__name__)
# httpx istek satırları kullanıcı adı içerir; INFO düzeyinde loglanmaz.
logging.getLogger("httpx").setLevel(logging.WARNING)
logging.getLogger("httpx2").setLevel(logging.WARNING)

limiter = RateLimiter(settings.rate_limit_count, settings.rate_limit_window)
# (tür, anahtar, yıl) -> (import_id, Stats); süreç içi, import id'si değişince geçersiz
_stats_cache: dict[tuple[str, str, int], tuple[str, Stats]] = {}
USERNAME = re.compile(r"^[A-Za-z0-9_]{2,32}$")
SNAPSHOT_ID_BYTES = 24  # token_urlsafe(24) = 192 bit, 32 karakter
OWNER_TOKEN_BYTES = 32


@asynccontextmanager
async def lifespan(app: FastAPI):
    db.init_db(settings.data_dir)
    with db.session_scope() as s:
        init_year_films(s, settings.usage_year)
    posters = PosterStore(
        settings.poster_dir, settings.tmdb_image_base, max_age_days=settings.poster_cache_days
    )
    app.state.posters = posters
    portreler = PortreStore(
        settings.poster_dir, settings.tmdb_image_base, max_age_days=settings.poster_cache_days
    )
    app.state.portreler = portreler
    worker = Worker(settings)
    app.state.worker = worker
    if settings.worker_enabled:
        worker.start()
    try:
        yield
    finally:
        worker.stop()
        posters.close()
        portreler.close()
        db.dispose()


app = FastAPI(title=settings.app_name, version=settings.version, lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in settings.cors_origins.split(",") if o.strip()],
    allow_methods=["GET", "POST", "DELETE"],
    allow_headers=["Content-Type", "Authorization"],
    max_age=600,
)


@app.get("/health")
async def health() -> dict[str, str]:
    """Canlılık: async ve anlık; ne DB'ye ne worker'a dokunur (iş parçacığı havuzunu beklemez)."""
    return {"status": "ok", "service": settings.app_name, "version": settings.version}


@app.get("/stats/summary")
def stats_summary(
    authorization: str | None = Header(None), session: Session = Depends(db.get_session)
) -> dict[str, object]:
    """Genel DEĞİL: STATS_TOKEN boşsa uç yok (404); doluysa `Authorization: Bearer <token>`."""
    token = settings.stats_token
    if not token:
        raise HTTPException(404)
    verilen = (authorization or "").removeprefix("Bearer ").strip()
    if not hmac.compare_digest(verilen.encode(), token.encode()):
        raise HTTPException(401)
    return summarize(session)


@app.get("/ready")
def ready() -> dict[str, str]:
    """Hazırlık: DB'ye `SELECT 1` atar. Healthcheck değil, elle/izleme içindir."""
    try:
        with db.session_scope() as s:
            s.execute(text("SELECT 1"))
    except Exception as exc:
        raise HTTPException(503, "db_unavailable") from exc
    return {"status": "ready"}


HERKESE_ACIK_YOLLAR = ("/posters/", "/people/", "/og/")
# Aynı anda en çok bu kadar istek işlenir (fazlası olay döngüsünde bekler: ucuz). Sınır, anyio iş
# parçacığı havuzundan (40) küçük olmalı: yield'li `get_session` bağımlılıklarının kapanışı da iş
# parçacığı ister; havuz tamamen dolarsa bağlantılar bırakılamaz ve istekler kilitlenir (ölçüldü).
_istek_siniri = asyncio.Semaphore(20)


@app.middleware("http")
async def gorsel_cors(request: Request, call_next):  # noqa: ANN001, ANN201
    """Poster/portre/OG görselleri herkese açık, çerezsizdir: `ACAO: *` sabit, `Vary: Origin` yok.
    Cloudflare kenar önbelleği tek kopya tutar; ilk isteyen Origin'siz olsa da (img etiketi)
    sonradan gelen `crossorigin` canvas isteği (paylaşım kartı) CORS hatası almaz."""
    if request.url.path in ("/health", "/ready"):
        return await call_next(request)  # canlılık hiçbir şeyi beklemez
    async with _istek_siniri:
        response = await call_next(request)
    if request.url.path.startswith(HERKESE_ACIK_YOLLAR) and response.status_code in (200, 304):
        response.headers["Access-Control-Allow-Origin"] = "*"
        if "vary" in response.headers:
            vary = [
                v.strip()
                for v in response.headers["vary"].split(",")
                if v.strip().lower() != "origin"
            ]
            if vary:
                response.headers["Vary"] = ", ".join(vary)
            else:
                del response.headers["vary"]
    return response


@app.get("/")
def root() -> dict[str, str]:
    return {"service": settings.app_name}


POSTER_CACHE_CONTROL = "public, max-age=2592000, stale-while-revalidate=86400"  # 30 gün


@app.get("/posters/{tmdb_id}/{boyut}.jpg")
def poster(
    tmdb_id: int,
    boyut: str,
    request: Request,
    session: Session = Depends(db.get_session),
) -> Response:
    """Poster (w92 | w185 | w500): cache'ten, yoksa TMDB CDN'inden indirip cache'leyerek.

    Yalnızca DB'de poster_path'i bilinen tmdb_id'ler (açık proxy değil). ETag içeriğin özeti.
    """
    if boyut not in BOYUTLAR:
        raise HTTPException(404, detail={"code": "poster_not_found"})
    rows = session.scalars(select(Film).where(Film.tmdb_id == tmdb_id)).all()
    rows = sorted(rows, key=lambda f: f.tmdb_type != "movie")
    path = next(((f.tmdb_json or {}).get("poster_path") for f in rows if f.tmdb_json), None)
    if not path or not re.fullmatch(r"/[A-Za-z0-9_-]{5,64}\.jpg", path):
        raise HTTPException(404, detail={"code": "poster_not_found"})
    file = request.app.state.posters.al(boyut, tmdb_id, path)
    if file is None:
        raise HTTPException(404, detail={"code": "poster_not_found"})
    data = file.read_bytes()
    etag = '"' + hashlib.sha256(data).hexdigest()[:24] + '"'
    headers = {"ETag": etag, "Cache-Control": POSTER_CACHE_CONTROL}
    if request.headers.get("if-none-match") == etag:
        return Response(status_code=304, headers=headers)
    return Response(data, media_type="image/jpeg", headers=headers)


@app.get("/people/{tmdb_person_id}/{boyut}.jpg")
def portre(
    tmdb_person_id: int,
    boyut: str,
    request: Request,
    session: Session = Depends(db.get_session),
) -> Response:
    """Kişi portresi (w185): poster ucuyla aynı cache/ETag/Cache-Control kuralları.

    Yalnızca `people` tablosunda profile_path'i bilinen kişiler (açık proxy değil).
    """
    if boyut not in PORTRE_BOYUTLAR:
        raise HTTPException(404, detail={"code": "person_not_found"})
    kisi = session.get(Person, tmdb_person_id)
    path = kisi.profile_path if kisi else None
    if not path or not re.fullmatch(r"/[A-Za-z0-9_-]{5,64}\.jpg", path):
        raise HTTPException(404, detail={"code": "person_not_found"})
    file = request.app.state.portreler.al(boyut, tmdb_person_id, path)
    if file is None:
        raise HTTPException(404, detail={"code": "person_not_found"})
    data = file.read_bytes()
    etag = '"' + hashlib.sha256(data).hexdigest()[:24] + '"'
    headers = {"ETag": etag, "Cache-Control": POSTER_CACHE_CONTROL}
    if request.headers.get("if-none-match") == etag:
        return Response(status_code=304, headers=headers)
    return Response(data, media_type="image/jpeg", headers=headers)


def _status(
    job: Import, session: Session, request: Request, *, reused: bool = False
) -> ImportStatus:
    queue = None
    if job.status == "pending":
        queue = request.app.state.worker.budget.queue_info(session, job)
    return ImportStatus(
        reused=reused,
        queue_position=queue.position if queue else None,
        estimated_wait_seconds=queue.wait_seconds if queue else None,
        wait_reason=queue.reason if queue else None,  # type: ignore[arg-type]
        blocked_until=queue.blocked_until if queue else None,
        id=job.id,
        kind=job.kind,  # type: ignore[arg-type]
        year=job.year,
        username=job.username,
        snapshot_id=job.snapshot_id,
        status=job.status,  # type: ignore[arg-type]
        progress=job.progress,
        stage_code=job.stage_code,
        stage_current=job.stage_current,
        stage_total=job.stage_total,
        error_code=job.error_code,
        created_at=job.created_at,
        finished_at=job.finished_at,
        ready_year=job.ready_year,
        background_progress=job.background_progress,
    )


@app.get("/config")
def public_config(
    response: Response, session: Session = Depends(db.get_session)
) -> dict[str, object]:
    """Arayüzün açılışta okuduğu genel ayarlar (gizli bilgi yok)."""
    response.headers["Cache-Control"] = "public, max-age=60"
    return {
        "scrape_enabled": settings.scrape_enabled,
        "usage": public_usage(session, settings.usage_min_imports, settings.usage_year),
    }


@app.post("/imports/scrape", response_model=ImportStatus, status_code=202)
def import_scrape(
    body: ScrapeRequest, request: Request, session: Session = Depends(db.get_session)
) -> ImportStatus:
    if not settings.scrape_enabled:
        raise HTTPException(503, detail={"code": "scrape_disabled"})
    limiter.check(client_ip(request))
    username = body.username.lower()
    # aynı kullanıcı+yıl için bekleyen/çalışan iş varsa onu döndür (çift tıklama)
    existing = session.scalar(
        select(Import).where(
            Import.kind == "scrape",
            Import.username == username,
            Import.year == body.year,
            Import.status.in_(("pending", "running")),
        )
    )
    if existing:
        return _status(existing, session, request)
    # taze veri: son scrape_fresh_hours içinde başarılı alım varsa yeni iş açılmaz
    cutoff = utcnow() - dt.timedelta(hours=settings.scrape_fresh_hours)
    fresh = session.scalar(
        select(Import)
        .where(
            Import.kind == "scrape",
            Import.username == username,
            Import.year == body.year,
            Import.status == "done",
            Import.finished_at > cutoff,
        )
        .order_by(Import.finished_at.desc())
        .limit(1)
    )
    if fresh:
        return _status(fresh, session, request, reused=True)
    job = Import(id=str(uuid.uuid4()), kind="scrape", year=body.year, username=username)
    session.add(job)
    session.commit()
    request.app.state.worker.wake()
    return _status(job, session, request)


def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _kuyruk_dolu_mu(request: Request) -> None:
    if request.app.state.worker.zip_queue_len() >= settings.zip_queue_max:
        raise HTTPException(
            503, detail={"code": "busy"}, headers={"Retry-After": "120"}
        )  # ZIP baytları bellekte bekler: kuyruk sınırsız büyürse OOM


@app.post("/imports/zip", response_model=ZipImportCreated, status_code=202)
async def import_zip(
    request: Request,
    file: UploadFile = File(...),
    year: int | None = Form(None, ge=1900, le=2100),
    session: Session = Depends(db.get_session),
) -> ZipImportCreated:
    """`year` (isteğe bağlı): önce hazırlanacak yıl (story'nin açılacağı yıl); yoksa ZIP'teki en
    son izleme yılı. Diğer yıllar ve watchlist arka planda sürer (bkz. ImportStatus.ready_year)."""
    limiter.check(client_ip(request))
    _kuyruk_dolu_mu(request)  # gövdeyi okumadan reddet
    limit = settings.zip_max_bytes
    declared = request.headers.get("content-length")
    if declared and declared.isdigit() and int(declared) > limit + 64 * 1024:
        raise HTTPException(413, detail={"code": "zip_too_large"})
    data = await file.read(limit + 1)
    if len(data) > limit:
        raise HTTPException(413, detail={"code": "zip_too_large"})
    if not data.startswith(b"PK"):
        raise HTTPException(400, detail={"code": "zip_invalid"})
    _kuyruk_dolu_mu(request)  # okurken başkaları dolduruduysa
    # ZIP verisi kullanıcı adına değil, tahmin edilemez bir snapshot'a yazılır.
    snapshot = Snapshot(id=secrets.token_urlsafe(SNAPSHOT_ID_BYTES), owner_token_hash="")
    owner_token = secrets.token_urlsafe(OWNER_TOKEN_BYTES)
    snapshot.owner_token_hash = _hash_token(owner_token)
    session.add(snapshot)
    session.flush()  # snapshot, import'tan önce yazılmalı (FK)
    job = Import(id=str(uuid.uuid4()), kind="zip", snapshot_id=snapshot.id, year=year)
    session.add(job)
    session.commit()
    request.app.state.worker.submit_zip(job.id, data)  # yalnızca bellekte
    return ZipImportCreated(**_status(job, session, request).model_dump(), owner_token=owner_token)


@app.get("/imports/{import_id}", response_model=ImportStatus)
def get_import(
    import_id: str, request: Request, session: Session = Depends(db.get_session)
) -> ImportStatus:
    job = session.get(Import, import_id)
    if job is None:
        raise HTTPException(404, detail={"code": "import_not_found"})
    return _status(job, session, request)


def _kisi_refleri(items: list[dict] | None) -> list[PersonRef]:
    return [
        PersonRef(id=p["id"], name=p["name"], has_portrait=bool(p.get("profile_path")))
        for p in items or []
    ]


def _film_info(f: Film) -> FilmInfo:
    t = f.tmdb_json or {}
    return FilmInfo(
        slug=f.letterboxd_slug,
        title=f.title,
        year=f.year,
        letterboxd_uri=f.letterboxd_uri,
        tmdb_id=f.tmdb_id,
        tmdb_match=f.tmdb_match,  # type: ignore[arg-type]
        tmdb_match_confidence=f.tmdb_match_confidence,
        tmdb_enriched=f.tmdb_json is not None,
        tmdb_candidate=TmdbCandidate(
            id=f.tmdb_candidate_id,
            title=f.tmdb_candidate_title,
            year=f.tmdb_candidate_year,
            score=f.tmdb_candidate_score or 0.0,
        )
        if f.tmdb_candidate_id and f.tmdb_id is None
        else None,
        runtime=t.get("runtime"),
        genres=t.get("genres") or [],
        production_countries=t.get("production_countries") or [],
        original_language=t.get("original_language"),
        popularity=t.get("popularity"),
        vote_average=t.get("vote_average"),
        vote_count=t.get("vote_count"),
        release_date=t.get("release_date"),
        poster_path=t.get("poster_path"),
        backdrop_path=t.get("backdrop_path"),
        poster_dominant=f.poster_dominant,
        poster_palette=f.poster_palette or [],
        poster_hue=f.poster_hue,
        poster_lightness=f.poster_lightness,
        poster_saturation=f.poster_saturation,
        poster_gray=f.poster_gray,
        directors=t.get("directors") or [],
        cast=t.get("cast") or [],
        director_people=_kisi_refleri(t.get("director_people")),
        cast_people=_kisi_refleri(t.get("cast_people")),
    )


def _origin(sources: set[str]) -> str | None:
    return None if not sources else (next(iter(sources)) if len(sources) == 1 else "mixed")


@app.get("/profiles/{username}/years/{year}", response_model=YearData)
def profile_year(username: str, year: int, session: Session = Depends(db.get_session)) -> YearData:
    """Herkese açık scrape verisi (kullanıcı adıyla anahtarlı)."""
    if not USERNAME.match(username):
        raise HTTPException(404, detail={"code": "profile_not_found"})
    profile = session.scalar(select(Profile).where(Profile.username == username.lower()))
    if profile is None:
        raise HTTPException(404, detail={"code": "profile_not_found"})
    return _year_data(
        session,
        profile.username,
        year,
        DiaryEntry.profile_id == profile.id,
        None,  # scrape'te watchlist yok (yalnızca ZIP)
    )


def _cached_stats(cache_key: tuple[str, str, int], import_id: str | None, data: YearData) -> Stats:
    """Sonuç import id'sine göre cache'lenir: yeni import gelince anahtar değişir, eski düşer."""
    if import_id is not None:
        hit = _stats_cache.get(cache_key)
        if hit is not None and hit[0] == import_id:
            return hit[1]
    stats = compute_stats(data)
    if import_id is not None:
        _stats_cache[cache_key] = (import_id, stats)
    return stats


def _profile_import_id(session: Session, username: str, year: int) -> str | None:
    return session.scalar(
        select(Import.id)
        .where(
            Import.kind == "scrape",
            Import.username == username.lower(),
            Import.year == year,
            Import.status == "done",
        )
        .order_by(Import.finished_at.desc())
        .limit(1)
    )


def _snapshot_import_id(session: Session, snapshot_id: str) -> str | None:
    return session.scalar(
        select(Import.id)
        .where(Import.snapshot_id == snapshot_id, Import.status == "done")
        .order_by(Import.finished_at.desc())
        .limit(1)
    )


@app.get("/profiles/{username}/years/{year}/stats", response_model=Stats)
def profile_stats(username: str, year: int, session: Session = Depends(db.get_session)) -> Stats:
    data = profile_year(username, year, session)
    import_id = _profile_import_id(session, username, year)
    return _cached_stats(("u", username.lower(), year), import_id, data)


@app.get("/snapshots/{snapshot_id}/years/{year}/stats", response_model=Stats)
def snapshot_stats(
    snapshot_id: str, year: int, session: Session = Depends(db.get_session)
) -> Stats:
    data = snapshot_year(snapshot_id, year, session)
    import_id = _snapshot_import_id(session, snapshot_id)
    return _cached_stats(("z", snapshot_id, year), import_id, data)


# --- Link önizleme görseli (Open Graph, 1200x630 PNG) ---
OG_CACHE_CONTROL = "public, max-age=3600, stale-while-revalidate=86400"
OG_DEFAULT_CACHE_CONTROL = "public, max-age=86400"
# Disk önbelleği (poster volume'u, yedeksiz): RAM şişmez, restart'ta kaybolmaz; import id'si
# değişince geçersiz (stats cache'iyle aynı kural).
_og_render = threading.Semaphore(2)
_og_cache = OgDiskCache(Path(settings.poster_dir) / "og", settings.og_cache_max_files)


def _og_response(png: bytes, etag: str, cache_control: str, request: Request) -> Response:
    headers = {"ETag": etag, "Cache-Control": cache_control}
    if request.headers.get("if-none-match") == etag:
        return Response(status_code=304, headers=headers)
    return Response(png, media_type="image/png", headers=headers)


def _og_default(dil: str, request: Request) -> Response:
    png = og.varsayilan(dil)
    etag = '"' + hashlib.sha256(png).hexdigest()[:24] + '"'
    return _og_response(png, etag, OG_DEFAULT_CACHE_CONTROL, request)


def _og_kart(
    key: tuple[str, str, int, str], import_id: str | None, stats: Stats, request: Request
) -> Response:
    dil = key[3]
    png = _og_cache.get(key, import_id) if import_id is not None else None
    if png is None:
        with _og_render:  # aynı anda en çok 2 çizim: CPU/GIL tüm API'yi yutmasın
            png = og.kart(stats, dil)
        if import_id is not None:
            _og_cache.put(key, import_id, png)
    etag = '"' + hashlib.sha256(png).hexdigest()[:24] + '"'
    return _og_response(png, etag, OG_CACHE_CONTROL, request)


def _og_dil(dil: str) -> str:
    return "tr" if dil == "tr" else "en"


@app.get("/og/default.png")
def og_default(request: Request, dil: str = "en") -> Response:
    return _og_default(_og_dil(dil), request)


@app.get("/og/profiles/{username}/{year}.png")
def og_profile(
    username: str,
    year: int,
    request: Request,
    dil: str = "en",
    session: Session = Depends(db.get_session),
) -> Response:
    """Veri yoksa (profil/yıl yok) genel görsel (200): önizleme hiçbir zaman kırık görünmez."""
    dil = _og_dil(dil)
    try:
        stats = profile_stats(username, year, session)
    except HTTPException:
        return _og_default(dil, request)
    if stats.unique_films == 0:
        return _og_default(dil, request)
    import_id = _profile_import_id(session, username, year)
    return _og_kart(("u", username.lower(), year, dil), import_id, stats, request)


@app.get("/og/snapshots/{snapshot_id}/{year}.png")
def og_snapshot(
    snapshot_id: str,
    year: int,
    request: Request,
    dil: str = "en",
    session: Session = Depends(db.get_session),
) -> Response:
    dil = _og_dil(dil)
    try:
        stats = snapshot_stats(snapshot_id, year, session)
    except HTTPException:
        return _og_default(dil, request)
    if stats.unique_films == 0:
        return _og_default(dil, request)
    import_id = _snapshot_import_id(session, snapshot_id)
    return _og_kart(("z", snapshot_id, year, dil), import_id, stats, request)


@app.get("/snapshots/{snapshot_id}/years/{year}", response_model=YearData)
def snapshot_year(
    snapshot_id: str, year: int, session: Session = Depends(db.get_session)
) -> YearData:
    """ZIP snapshot'ı; id'yi bilen herkes okuyabilir (link paylaşımı)."""
    snap = session.get(Snapshot, snapshot_id)
    if snap is None:
        raise HTTPException(404, detail={"code": "snapshot_not_found"})
    return _year_data(
        session,
        snap.display_username or "",
        year,
        DiaryEntry.snapshot_id == snapshot_id,
        WatchlistItem.snapshot_id == snapshot_id,
    )


@app.delete("/snapshots/{snapshot_id}", status_code=204)
def remove_snapshot(
    snapshot_id: str,
    request: Request,
    authorization: str | None = Header(default=None),
    session: Session = Depends(db.get_session),
) -> None:
    """Snapshot'ı ve verisini siler. `Authorization: Bearer <owner_token>` gerekir."""
    limiter.check("del:" + client_ip(request))
    scheme, _, token = (authorization or "").partition(" ")
    if scheme.lower() != "bearer" or not token.strip():
        raise HTTPException(
            401, detail={"code": "owner_token_required"}, headers={"WWW-Authenticate": "Bearer"}
        )
    snap = session.get(Snapshot, snapshot_id)
    if snap is None:
        raise HTTPException(404, detail={"code": "snapshot_not_found"})
    if not hmac.compare_digest(snap.owner_token_hash, _hash_token(token.strip())):
        raise HTTPException(403, detail={"code": "owner_token_invalid"})
    delete_snapshot(session, snapshot_id)
    session.commit()
    for key in [k for k in _stats_cache if k[0] == "z" and k[1] == snapshot_id]:
        _stats_cache.pop(key, None)
    _og_cache.delete_snapshot(snapshot_id)


def _year_data(session: Session, username: str, year: int, diary_where, wl_where) -> YearData:
    """wl_where=None: bu kaynakta watchlist yok (scrape)."""
    rows = session.execute(
        select(DiaryEntry, Film)
        .join(Film, Film.letterboxd_slug == DiaryEntry.film_slug)
        .where(diary_where, extract("year", DiaryEntry.watched_date) == year)
        .order_by(DiaryEntry.watched_date, DiaryEntry.id)
    ).all()
    if not rows:
        raise HTTPException(404, detail={"code": "year_no_data"})
    wl = (
        session.execute(
            select(WatchlistItem, Film)
            .join(Film, Film.letterboxd_slug == WatchlistItem.film_slug)
            .where(wl_where)
            .order_by(Film.title)
        ).all()
        if wl_where is not None
        else []
    )

    infos: dict[str, FilmInfo] = {}

    def info(f: Film) -> FilmInfo:
        if f.letterboxd_slug not in infos:
            infos[f.letterboxd_slug] = _film_info(f)
        return infos[f.letterboxd_slug]

    diary = [
        DiaryItem(
            watched_date=e.watched_date,
            logged_date=e.logged_date,
            rating=e.rating,
            rewatch=e.rewatch,
            liked=e.liked,
            has_review=e.has_review,
            tags=e.tags or [],
            source=e.source,  # type: ignore[arg-type]
            film=info(f),
        )
        for e, f in rows
    ]
    distribution = {f"{i / 2:.1f}": 0 for i in range(1, 11)} | {"unrated": 0}
    runtime = missing = 0
    for d in diary:
        distribution["unrated" if d.rating is None else f"{d.rating:.1f}"] += 1
        if d.film.runtime:
            runtime += d.film.runtime
        else:
            missing += 1
    unique = {d.film.slug: d.film for d in diary}
    unmatched = sorted((f for f in unique.values() if f.tmdb_id is None), key=lambda f: f.title)
    liked_known = [d.liked for d in diary if d.liked is not None]
    counts = YearCounts(
        diary_entries=len(diary),
        unique_films=len(unique),
        rewatches=sum(d.rewatch for d in diary),
        reviews=sum(d.has_review for d in diary),
        rated_entries=sum(d.rating is not None for d in diary),
        liked_entries=sum(liked_known) if liked_known else None,
        total_runtime_minutes=runtime,
        entries_without_runtime=missing,
        watchlist=len(wl),
        rating_distribution=distribution,
        tmdb_unmatched_films=len(unmatched),
    )
    return YearData(
        username=username,
        year=year,
        sources={
            "diary": _origin({d.source for d in diary}),
            "watchlist": _origin({w.source for w, _ in wl}),
        },
        watchlist_available=wl_where is not None,
        counts=counts,
        diary=diary,
        watchlist=[
            WatchlistEntry(added_date=w.added_date, source=w.source, film=info(f))  # type: ignore[arg-type]
            for w, f in wl
        ],
        tmdb_unmatched=unmatched,
    )
